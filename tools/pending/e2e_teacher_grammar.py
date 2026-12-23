#!/usr/bin/env python3
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8779


def wait_js(target, expr, timeout=20000):
    import time
    end = time.time() + timeout / 1000
    while not target.evaluate(expr):
        if time.time() > end:
            raise TimeoutError('wait_js hết giờ: ' + expr[:90])
        time.sleep(0.15)


def main():
    e2e.serve()
    results = []

    def check(name, ok, detail=''):
        results.append((name, bool(ok)))
        print(('✅' if ok else '❌'), name, detail)

    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, locale='vi-VN')
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
        page = ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: m.type == 'error' and errs.append('console: ' + m.text))
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=15000)
        page.fill('#oName', 'Chung'); page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef'); page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000)

        def open_webapp(url, marker):
            page.evaluate("""(u) => { const b = document.createElement('button'); b.dataset.webapp = u; b.innerHTML = '<b>x</b>'; document.getElementById('vHome').appendChild(b); b.click(); b.remove(); }""", url)
            page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
            fr = None
            for _ in range(150):
                fr = next((f for f in page.frames if f != page.main_frame and marker in f.url), None)
                if fr:
                    try:
                        if fr.evaluate('document.readyState') == 'complete':
                            break
                    except Exception:
                        pass
                page.wait_for_timeout(200)
            return fr

        fr = open_webapp('/webapp/vip?teacher=1', '/webapp/vip')
        wait_js(fr, '!!(window.TeacherRoom && window.TEACHER_GRAMMAR && window.LiveLevel)')
        fr.evaluate("localStorage.removeItem('vz_tr_gram_recent_v1'); localStorage.removeItem('vz_tr_gram_lv_v1')")
        cta = fr.query_selector('#trOpenGrammar')
        check('Trang chính có nút "Học ngữ pháp với giáo viên"', cta and cta.is_visible() and 'ngữ pháp' in cta.inner_text().lower())
        check('Trang chính không còn bảng trình độ (đã chuyển lên đầu trang Chọn chủ đề / Ngữ pháp)', fr.evaluate("!document.querySelector('#trHome .tr-lvl')"))

        cta.scroll_into_view_if_needed(); page.wait_for_timeout(300)
        page.screenshot(path=str(e2e.SHOTS / 'grammar_home.png'))
        cta.click()
        fr.wait_for_selector('#trGrammar:not([hidden])', timeout=5000)
        top = fr.evaluate("""(() => { const g = document.getElementById('trGrammar'); const box = g.querySelector('.tr-lvl.tr-lvl-top');
          return { lv: box ? [...box.querySelectorAll('[data-live-lv]')].map(b => b.textContent) : [], title: box ? box.querySelector('.tr-lvl-h').textContent : '',
                   above: !!box && box.getBoundingClientRect().bottom <= g.querySelector('.tr-search').getBoundingClientRect().top + 1,
                   afterHeader: !!box && !!box.previousElementSibling && box.previousElementSibling.classList.contains('tr-ph') }; })()""")
        check('Ngữ pháp A1 → C2: "Lựa chọn trình độ khi nói chuyện" ở hàng đầu (ngay dưới tiêu đề, trên ô tìm kiếm)',
              top['lv'] == ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] and 'Lựa chọn trình độ khi nói chuyện' in top['title'] and top['above'] and top['afterHeader'], json.dumps(top, ensure_ascii=False))
        tabs = fr.evaluate("[...document.querySelectorAll('#trGLv [data-glv]')].map(b => b.dataset.glv)")
        check('Danh sách ngữ pháp có 6 tab A1 → C2', tabs == ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], str(tabs))
        counts = {}
        for lv in tabs:
            fr.click(f'#trGLv [data-glv="{lv}"]')
            counts[lv] = fr.evaluate(f"""(() => {{ const c = [...document.querySelectorAll('#trGList [data-gid]')]; return c.every(x => x.querySelector('.tr-badge').textContent === '{lv}') ? c.length : -1; }})()""")
        expect = fr.evaluate("(() => { const o = {}; TEACHER_GRAMMAR.topics.forEach(t => o[t.lv] = (o[t.lv] || 0) + 1); return o; })()")
        check('Mỗi tab hiện đúng các chủ điểm của trình độ đó', counts == expect and sum(counts.values()) >= 60, json.dumps(counts))
        check('Tab đang chọn được nhớ (vz_tr_gram_lv_v1)', fr.evaluate("JSON.parse(localStorage.getItem('vz_tr_gram_lv_v1'))") == 'C2')
        page.screenshot(path=str(e2e.SHOTS / 'grammar_list_c2.png'))
        fr.fill('#trGQ', 'bi dong')
        hits = fr.evaluate("[...document.querySelectorAll('#trGList [data-gid]')].map(b => b.dataset.gid)")
        check('Tìm "bi dong" (không dấu) → các chủ điểm câu bị động (khớp nguyên cụm)', {'g-b1-passive', 'g-b2-advanced-passive'} <= set(hits) and len(hits) <= 4, str(hits))
        fr.fill('#trGQ', 'hien tai hoan thanh')
        hits = fr.evaluate("[...document.querySelectorAll('#trGList [data-gid]')].map(b => b.dataset.gid)")
        check('Tìm "hien tai hoan thanh" → các chủ điểm thì hiện tại hoàn thành', 'g-a2-present-perfect' in hits and 'g-b1-ppc' in hits and len(hits) <= 6, str(hits))
        fr.click('#trGQx')
        fr.click('#trGLv [data-glv="B1"]')
        fr.click('#trGList [data-gid="g-b1-passive"]')
        fr.wait_for_selector('#trDetail:not([hidden])', timeout=5000)
        page.wait_for_timeout(400)
        d = fr.evaluate("""(() => { const r = document.getElementById('trDetailIn');
          return { title: r.querySelector('h3').textContent, form: (r.querySelector('.tr-g-form') || {}).innerHTML || '',
                   mis: r.querySelectorAll('.tr-g-mis li').length, ex: r.querySelectorAll('.tr-phrase').length,
                   goals: r.querySelectorAll('.tr-d-goals li').length, lv: r.querySelectorAll('.tr-lvl [data-live-lv]').length, mini: !!r.querySelector('.tr-lvl-mini [data-lvl-change]'),
                   start: document.getElementById('trDetailStart').textContent }; })()""")
        check('Thẻ chủ điểm: tiêu đề, cấu trúc, mục tiêu, câu ví dụ, lỗi hay gặp; cuối thẻ chỉ còn dòng trình độ nhỏ + nút Đổi',
              'bị động' in d['title'].lower() and d['form'].count('<br>') >= 2 and d['mis'] >= 2 and d['ex'] >= 3 and d['goals'] >= 2 and d['lv'] == 0 and d['mini'] and 'Học chủ điểm' in d['start'], json.dumps(d, ensure_ascii=False)[:300])
        on_top = fr.evaluate("""(() => { const b = document.getElementById('trDetailStart').getBoundingClientRect();
          const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!(el && el.closest('#trDetail')); })()""")
        check('Thẻ chủ điểm nổi trên danh sách ngữ pháp (nút Bắt đầu bấm được)', on_top)
        page.screenshot(path=str(e2e.SHOTS / 'grammar_detail_b1.png'))

        fr.click('#trDetailIn [data-lvl-change]')
        page.wait_for_timeout(300)
        check('Nút "Đổi trình độ" → đóng thẻ, về đầu danh sách ngữ pháp', fr.evaluate("document.getElementById('trDetail').hidden && !document.getElementById('trGrammar').hidden"))
        fr.click('#trGrammar .tr-lvl [data-live-lv="C1"]')
        check('Chọn mức khác trình độ (C1) → dùng lựa chọn riêng C1', fr.evaluate("LiveLevel.get()") == 'C1' and fr.evaluate("localStorage.getItem('vz_live_level')") == 'C1'
              and fr.evaluate("document.querySelector('#trGrammar .tr-lvl [data-live-lv].on').dataset.liveLv") == 'C1')
        fr.click('#trGrammar .tr-lvl [data-live-lv="A1"]')
        check('Chọn lại đúng trình độ của mình (A1) → quay về "theo trình độ", bỏ lựa chọn riêng', fr.evaluate("LiveLevel.get()") == 'A1' and fr.evaluate("LiveLevel.user()") == 'A1'
              and fr.evaluate("localStorage.getItem('vz_live_level')") is None and fr.evaluate("!!document.querySelector('#trGrammar .tr-lvl .tr-teach') && !document.querySelector('#trGrammar .tr-lvl-src')"))
        fr.evaluate("LiveLevel.setUser('B1'); TeacherRoom.renderLevels()")
        check('Trình độ hồ sơ đổi sang B1 (chưa có lựa chọn riêng) → mức nói chuyện tự theo B1', fr.evaluate("LiveLevel.get()") == 'B1'
              and fr.evaluate("document.querySelector('#trGrammar .tr-lvl [data-live-lv].on').dataset.liveLv") == 'B1')
        fr.evaluate("LiveLevel.setUser('A1'); TeacherRoom.renderLevels()")
        page.screenshot(path=str(e2e.SHOTS / 'grammar_level_top.png'))
        fr.click('#trGList [data-gid="g-b1-passive"]')
        fr.wait_for_selector('#trDetail:not([hidden])', timeout=5000)
        page.wait_for_timeout(300)
        mini = fr.evaluate("document.querySelector('#trDetailIn .tr-lvl-mini').textContent")
        check('Thẻ chủ điểm báo trình độ đang chọn A1 · 85% tiếng Việt', 'A1' in mini and '85%' in mini, mini)
        fr.evaluate("""window.__calls = []; window.teacherToggleLive = async () => {
          window.__calls.push({ topic: TeacherRoom.liveTopic(), live: window.LiveLevel ? LiveLevel.get() : '', }); }; 0;""")
        fr.click('#trDetailStart')
        try:
            wait_js(fr, 'window.__calls.length === 1', 5000)
        except TimeoutError:
            print('DEBUG', fr.evaluate("({ t: typeof teacherToggleLive, same: window.teacherToggleLive === teacherToggleLive, calls: window.__calls.length, detail: document.getElementById('trDetail').hidden, call: document.getElementById('trCall') && document.getElementById('trCall').className, fb: document.getElementById('teacherFeedback').textContent, st: document.getElementById('trCallStatus').textContent })"))
            raise
        call = fr.evaluate('window.__calls[0]')
        tp = call['topic'] or {}
        check('Bắt đầu học → liveTopic() kind "grammar", level B1, có structure + mistakes + câu ví dụ',
              tp.get('kind') == 'grammar' and tp.get('id') == 'g-b1-passive' and tp.get('level') == 'B1' and ' | ' in tp.get('structure', '')
              and len(tp.get('mistakes') or []) >= 2 and len(tp.get('phrases') or []) >= 3 and call['live'] == 'A1', json.dumps(call, ensure_ascii=False)[:300])
        callv = fr.evaluate("""({ topic: document.getElementById('trCallTopic').textContent,
          phr: !document.getElementById('trCallPhrasesWrap').classList.contains('hide') && document.querySelectorAll('#trCallPhrases [data-say]').length,
          sheets: ['trGrammar', 'trDetail'].every(id => document.getElementById(id).hidden) })""")
        check('Màn gọi hiện tên chủ điểm + câu ví dụ, đã đóng các bảng chọn', 'bị động' in callv['topic'].lower() and callv['phr'] >= 3 and callv['sheets'], json.dumps(callv, ensure_ascii=False))
        check('Chủ điểm vừa học vào "Gần đây" (vz_tr_gram_recent_v1)', fr.evaluate("JSON.parse(localStorage.getItem('vz_tr_gram_recent_v1') || '[]')[0]") == 'g-b1-passive')
        wait_js(fr, "!document.getElementById('trOther').closest('.hide') && document.getElementById('trOther').offsetParent !== null", 8000)
        fr.click('#trOther')
        fr.wait_for_selector('#trGrammar:not([hidden])', timeout=5000)
        st = fr.evaluate("({ tabs: [...document.querySelectorAll('#trGLv [data-glv]')].map(b => b.dataset.glv), on: (document.querySelector('#trGLv .on') || {}).dataset.glv })")
        check('"Chủ đề khác" sau buổi ngữ pháp → về danh sách ngữ pháp (tab B1), có tab Gần đây', st['tabs'][0] == 'recent' and st['on'] == 'B1', json.dumps(st))
        fr.press('#trGQ', 'Escape')
        page.wait_for_timeout(200)
        check('Phím Esc đóng danh sách ngữ pháp', fr.evaluate("document.getElementById('trGrammar').hidden"))
        page.click('#waClose'); page.wait_for_timeout(800)

        fr = open_webapp('/webapp/vip?teacher=1&grammar=g-c2-literary-inversion', 'grammar=g-c2')
        if fr:
            try:
                wait_js(fr, "!!document.getElementById('trDetail') && !document.getElementById('trDetail').hidden", 15000)
                ttl = fr.evaluate("document.querySelector('#trDetailIn h3').textContent")
            except TimeoutError:
                ttl = ''
        else:
            ttl = ''
        check('Mở thẳng ?grammar=<id> → thẻ chủ điểm C2', 'Đảo ngữ văn chương' in ttl, ttl or 'không thấy iframe')
        page.click('#waClose'); page.wait_for_timeout(800)

        fr = open_webapp('/webapp/voice', '/webapp/voice')
        try:
            wait_js(fr, "document.querySelectorAll('#lvlSeg button, #lvlBox button').length >= 6", 15000)
            vb = fr.evaluate("[...document.querySelectorAll('#lvlSeg button, #lvlBox button')].map(b => b.textContent.trim())")
        except TimeoutError:
            vb = []
        check('Hội thoại Live (voice.html) có hàng nút trình độ A1…C2, không còn "Tự động"', vb == ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], str(vb))
        if vb:
            wait_js(fr, "!!window.LiveLevel && LiveLevel.user() === 'A1'", 10000)
            on = fr.evaluate("[...document.querySelectorAll('#lvlSeg button.on')].map(b => b.textContent.trim())")
            check('Hội thoại Live: mặc định đang chọn trình độ của người dùng (A1); đoạn mô tả trình độ (#lvlHint) đã bỏ', on == ['A1'] and not fr.evaluate("!!document.getElementById('lvlHint') || !!document.querySelector('.lvl-hint')"), str(on))
        if vb:
            fr.click('#lvlBox button:has-text("B1"), #lvlSeg button:has-text("B1")')
            check('Chọn B1 ở Hội thoại Live → dùng chung lựa chọn với Gặp giáo viên', fr.evaluate("localStorage.getItem('vz_live_level')") == 'B1')
            mix = fr.evaluate("document.getElementById('lvlMix').textContent")
            check('Hội thoại Live hiện tỉ lệ ngôn ngữ của B1 (40% tiếng Việt)', '40% tiếng Việt' in mix and not fr.evaluate("document.getElementById('lvlBar').classList.contains('hide')"), mix)
        page.screenshot(path=str(e2e.SHOTS / 'voice_live_level.png'))
        page.click('#waClose'); page.wait_for_timeout(500)

        bad = [e for e in errs if 'Failed to load resource' not in e and 'net::ERR' not in e]
        check('Không có lỗi JS/CSP', not bad, ' | '.join(bad)[:400])
        b.close()
    ok = sum(1 for _, x in results if x)
    print(f'\n{ok}/{len(results)} đạt')
    sys.exit(0 if ok == len(results) else 1)


if __name__ == '__main__':
    main()
