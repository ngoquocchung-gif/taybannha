#!/usr/bin/env python3
import re
import sys
import time

from playwright.sync_api import sync_playwright

import e2e

SHOTS = e2e.SHOTS


def main():
    e2e.serve()
    errors, results = [], []

    def check(name, ok, detail=''):
        results.append(bool(ok))
        print(('✅' if ok else '❌'), name, detail)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for scheme in ('light', 'dark'):
            ctx = browser.new_context(viewport={'width': 360, 'height': 780}, color_scheme=scheme, locale='vi-VN')
            ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
            page = ctx.new_page()
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda m: m.type == 'error' and 'favicon' not in m.text and errors.append('console: ' + m.text))
            page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
            page.wait_for_selector('#boot', state='hidden', timeout=120000)
            e2e.pick_language(page)
            page.wait_for_selector('#oName', timeout=10000)
            page.fill('#oName', 'Lan'); page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef'); page.click('#oGo')
            page.wait_for_selector('#vHome:not([hidden])', timeout=60000)
            page.evaluate("""() => { const now = Date.now(); localStorage.setItem('vz_grammar_progress_v1', JSON.stringify({
              'g-a1-be': { m: 60, step: 1, next: now - 86400000, last: now - 4 * 86400000, n: 2 },
              'g-a1-pronouns': { m: 30, step: 0, next: now + 86400000, last: now - 3600000, n: 1 } })); }""")
            tag = scheme[0]

            page.click('#tabbar [data-view=progress]')
            page.wait_for_selector('#pgHub [data-lp=plan]', timeout=30000)
            page.wait_for_selector('#pgHub [data-lp=review]', timeout=30000)
            check(f'[{scheme}] Tiến độ: lối vào Kế hoạch hôm nay + Ôn tập tổng hợp', True)
            page.screenshot(path=str(SHOTS / f'lh_{tag}_entries.png'))

            page.click('#pgHub [data-lp=plan]')
            page.wait_for_selector('#sheetCard .lp-task', timeout=30000)
            txt = page.inner_text('#sheetCard')
            check(f'[{scheme}] Kế hoạch lập trước khi có dữ liệu Ngữ pháp → gợi ý "Tạo lại" cho mục mới đến hạn (không tự xóa task cũ)',
                  'Mới đến hạn' in txt and 'chủ điểm ngữ pháp' in txt, txt[:160].replace('\n', ' '))
            overflow = page.evaluate("document.getElementById('sheetCard').scrollWidth - document.getElementById('sheetCard').clientWidth")
            check(f'[{scheme}] Kế hoạch: không tràn ngang ở 360 px', overflow <= 1, f'dư {overflow}px')
            page.screenshot(path=str(SHOTS / f'lh_{tag}_plan.png'))
            page.click('#sheetCard [data-lpm="10"]')
            e2e.wait_js(page, "!!document.querySelector('#sheetCard [data-lpm=\"10\"].on')", 20000)
            mins = page.inner_text('#sheetCard .lp-prog')
            m = re.search(r'/(\d+)\s*phút', mins)
            check(f'[{scheme}] Đổi thời lượng 10 phút → kế hoạch lập lại trong dung sai', m and int(m.group(1)) <= 12, mins)
            page.locator('#sheetCard .lp-task').first.locator('[data-lpt=start]').click()
            page.wait_for_selector('#webapp:not([hidden])', timeout=15000)
            src = page.get_attribute('#waFrame', 'src') or ''
            check(f'[{scheme}] Bắt đầu task → mở đúng WebApp Ngữ pháp #/review', 'grammar.html' in src and src.endswith('#/review'), src)
            frame = page.frame_locator('#waFrame')
            frame.locator('body').wait_for(timeout=20000)
            time.sleep(1.5)
            fr = next(f for f in page.frames if 'grammar.html' in (f.url or ''))
            res = fr.evaluate("""async () => { const r = window.LearningEvents.record({ event_id: 'grammar:g-a1-be:e2e-' + Date.now(), source_module: 'grammar',
              activity_type: 'grammar_review_complete', skill: 'grammar', target_type: 'grammar_topic', target_key: 'g-a1-be', score: 100, max_score: 100 });
              await window.LearningEvents.flush(); return { ok: r.ok, pending: window.LearningEvents.pending() }; }""")
            check(f'[{scheme}] WebApp → LearningEvents gửi được qua cầu nối, không còn hàng chờ', res.get('ok') and res.get('pending') == 0, str(res))
            page.click('#waClose')
            page.wait_for_selector('#webapp', state='hidden')
            page.wait_for_selector('#sheetCard .lp-task', timeout=30000)
            check(f'[{scheme}] Task ôn ngữ pháp chuyển "Đã xong" sau khi module ghi nhận', page.locator('#sheetCard .lp-task.completed').count() >= 1
                  and 'Đã xong' in page.inner_text('#sheetCard'))
            page.click('#lpClose')

            page.click('#pgHub [data-lp=review]')
            page.wait_for_selector('#sheetCard .lp-filter', timeout=30000)
            page.click('#sheetCard [data-lrf=grammar]')
            page.wait_for_timeout(300)
            rtxt = page.inner_text('#sheetCard')
            check(f'[{scheme}] Ôn tập tổng hợp: lọc Ngữ pháp hiện chủ điểm yếu kèm lý do', 'Cần cải thiện' in rtxt and 'Ngữ pháp' in rtxt, rtxt[:160].replace('\n', ' '))
            page.screenshot(path=str(SHOTS / f'lh_{tag}_review.png'))
            page.click('#lrClose')

            page.click('#tabbar [data-view=progress]')
            page.wait_for_selector('#pgHub .lp-skill, #pgHub .pg-card h3', timeout=30000)
            e2e.wait_js(page, "/Hồ sơ năng lực/.test(document.getElementById('progressBody').innerText)", 30000)
            ptxt = page.inner_text('#progressBody')
            check(f'[{scheme}] Tiến độ: phần cũ còn + 3 thẻ mới, không NaN/undefined/null',
                  all(s in ptxt for s in ('Tổng quan', '7 ngày qua', 'Kế hoạch hôm nay', 'Ôn tập tổng hợp', 'Hồ sơ năng lực', 'Điểm cần cải thiện'))
                  and not re.search(r'NaN|undefined|null', ptxt))
            ow = page.evaluate("document.getElementById('vProgress').scrollWidth - document.getElementById('vProgress').clientWidth")
            check(f'[{scheme}] Tiến độ: không tràn ngang ở 360 px', ow <= 1, f'dư {ow}px')
            page.screenshot(path=str(SHOTS / f'lh_{tag}_progress.png'), full_page=True)
            page.click('#pgHub [data-lp=report]')
            page.wait_for_selector('#sheetCard [data-lrd]', timeout=30000)
            page.click('#sheetCard [data-lrd="30"]')
            page.wait_for_selector('#sheetCard [data-lrd="30"].on', timeout=30000)
            check(f'[{scheme}] Báo cáo 30 ngày mở được, không tuyên bố tiến bộ khi chưa đủ dữ liệu', 'Chưa đủ dữ liệu để so sánh' in page.inner_text('#sheetCard'))
            page.screenshot(path=str(SHOTS / f'lh_{tag}_report.png'))
            page.click('#lrpClose')

            page.click('#tabbar [data-view=home]')
            page.wait_for_timeout(800)
            check(f'[{scheme}] Trang chủ: hero chỉ còn lời chào + trình độ, không còn chip số liệu và nút kế hoạch', page.locator('#vHome #ctaToday, #vHome .hero-stats').count() == 0)
            page.screenshot(path=str(SHOTS / f'lh_{tag}_home.png'))
            tabs = page.locator('#tabbar [data-view]').count()
            check(f'[{scheme}] Vẫn đúng 5 tab điều hướng', tabs == 5)
            ctx.close()
        browser.close()
    bad = [e for e in errors if 'ERR_' not in e]
    check('Không có lỗi JS/console mới', not bad, '; '.join(bad)[:300])
    failed = len(results) - sum(results)
    print(f'\n{sum(results)} passed, {failed} failed')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
