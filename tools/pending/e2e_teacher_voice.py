#!/usr/bin/env python3
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8785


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
                try:
                    b = q.post_data_json
                    sc = b['generationConfig']['speechConfig']
                    tts_req.append({'lang': sc.get('languageCode'), 'voice': sc['voiceConfig']['prebuiltVoiceConfig']['voiceName'], 'text': b['contents'][0]['parts'][0]['text']})
                except Exception:
                    pass
            return e2e.route_google(r)

        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), route)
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
        e2e.wait_js(page, '!!(window.AppHost && AppHost.build)', 20000)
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

        page.evaluate("AppHost.openWebApp('/webapp/vip?teacher=1')")
        fr = wait_frame('!!window.TeacherRoom')
        page.wait_for_timeout(800)
        lab = fr.evaluate("({ t: document.querySelector('#trOpenTopics > b').textContent, g: document.querySelector('#trOpenGrammar > b').textContent })")
        check('Đang là Cô Lily: nút "Trò chuyện với cô Lily theo chủ đề" và "Học ngữ pháp với cô Lily"',
              lab['t'] == 'Trò chuyện với cô Lily theo chủ đề' and lab['g'] == 'Học ngữ pháp với cô Lily', str(lab))
        fr.evaluate("TeacherRoom.openGrammar()"); page.wait_for_timeout(600)
        gl = fr.evaluate("document.getElementById('trGrammar').getAttribute('aria-label')")
        check('Bảng ngữ pháp có tên "Học ngữ pháp với cô Lily"', gl == 'Học ngữ pháp với cô Lily', gl)
        box = fr.evaluate("""(() => { const b = document.querySelector('#trGrammar .tr-lvl'); return b ? { hint: !!b.querySelector('.tr-lvl-hint'), src: !!b.querySelector('.tr-lvl-src'),
            teach: (b.querySelector('.tr-teach') || {}).textContent || '', img: (b.querySelector('.tr-teach img') || {}).src || '', h: Math.round(b.getBoundingClientRect().height) } : null; })()""")
        check('Khung trình độ gọn: bỏ 2 dòng mô tả, thay bằng dòng "Cô Lily · giọng Aoede · Đổi" có ảnh Lily',
              box and not box['hint'] and not box['src'] and 'Cô Lily · giọng Aoede' in box['teach'] and 'Đổi' in box['teach'] and 'lily_' in box['img'], str(box))
        page.wait_for_timeout(300); page.screenshot(path=str(e2e.SHOTS / 'teacher_voice_row.png'))

        fr.click('#trGrammar .tr-teach'); page.wait_for_timeout(500)
        st = fr.evaluate("""(() => ({ open: !document.getElementById('trVoiceSheet').hidden, who: [...document.querySelectorAll('#trVoiceSheet .tr-who')].map(x => x.dataset.who),
            on: (document.querySelector('#trVoiceSheet .tr-who.on') || {}).dataset?.who, n: document.querySelectorAll('#trVoiceSheet .tr-voice').length,
            cur: (document.querySelector('#trVoiceSheet .tr-voice.on [data-voice]') || {}).dataset?.voice }))()""")
        check('Bảng Giáo viên & giọng đọc: Cô Lily / Thầy Leo, đang chọn Lily, 14 giọng nữ, đang dùng Aoede',
              st['open'] and st['who'] == ['lily', 'leo'] and st['on'] == 'lily' and st['n'] == 14 and st['cur'] == 'Aoede', str(st))
        page.wait_for_timeout(300); page.screenshot(path=str(e2e.SHOTS / 'teacher_voice_sheet_lily.png'))
        fr.click('#trVoiceSheet [data-voice="Kore"]'); page.wait_for_timeout(200)
        saved = fr.evaluate("JSON.parse(localStorage.getItem('vz_teacher'))")
        check('Chọn giọng Kore → lưu ngay', saved == {'t': 'lily', 'v': {'lily': 'Kore'}} and fr.evaluate("document.querySelector('#trVoiceSheet .tr-voice.on [data-voice]').dataset.voice") == 'Kore', str(saved))
        nplay = fr.evaluate("document.querySelectorAll('#trVoiceSheet [data-play], #trVoiceSheet .tr-v-play').length")
        check('Bảng giọng đọc KHÔNG còn nút ▶ nghe thử (14 hàng giọng chỉ còn nút chọn)', nplay == 0 and '▶' not in fr.inner_text('#trVoiceSheet') and fr.evaluate("document.querySelectorAll('#trVoiceSheet .tr-voice [data-voice]').length") == 14, f'{nplay} nút ▶')
        check('Bộ Live không còn hàm nghe thử (speakPreview đã xóa)', fr.evaluate("typeof LiveTeacherClient === 'undefined' || typeof LiveTeacherClient.speakPreview === 'undefined'"))
        tip = fr.inner_text('#trVoiceSheet .tr-d-tip:last-of-type') if fr.evaluate("!!document.querySelector('#trVoiceSheet .tr-d-tip')") else ''
        check('Bảng có ghi chú ngắn: giọng chọn dùng ngay trong mọi cuộc gọi', 'mọi cuộc gọi' in tip, tip[:90])

        fr.click('#trVoiceSheet [data-who="leo"]'); page.wait_for_timeout(300)
        st = fr.evaluate("""(() => ({ on: (document.querySelector('#trVoiceSheet .tr-who.on') || {}).dataset?.who, n: document.querySelectorAll('#trVoiceSheet .tr-voice').length,
            cur: (document.querySelector('#trVoiceSheet .tr-voice.on [data-voice]') || {}).dataset?.voice, names: [...document.querySelectorAll('#trVoiceSheet [data-voice]')].map(x => x.dataset.voice) }))()""")
        check('Chọn Thầy Leo → 16 giọng nam, mặc định Charon', st['on'] == 'leo' and st['n'] == 16 and st['cur'] == 'Charon' and 'Aoede' not in st['names'] and 'Puck' in st['names'], str(st))
        fr.click('#trVoiceSheet [data-voice="Puck"]'); page.wait_for_timeout(200)
        fr.click('#trVoiceSheet [data-voice="Puck"]'); page.wait_for_timeout(200)
        page.wait_for_timeout(300); page.screenshot(path=str(e2e.SHOTS / 'teacher_voice_sheet_leo.png'))
        fr.click('#trVoiceSheet .tr-start')
        page.wait_for_timeout(1500)
        fr = wait_frame('!!window.TeacherRoom')
        page.wait_for_timeout(1000)
        info = fr.evaluate("""(() => ({ ava: [...document.querySelectorAll('[data-ava] img')].map(i => i.getAttribute('src')),
            imgs: [...document.querySelectorAll('img')].map(i => i.getAttribute('src') || '').filter(s => /lily_|leo_/.test(s)),
            lily: /Lily/.test(document.body.innerText), leo: /Thầy Leo/.test(document.body.innerText), hero: (document.querySelector('#trHome .tr-hero') || {}).innerText || '' }))()""")
        check('Đóng bảng → trang tải lại với Thầy Leo: ảnh động leo_idle ở mọi chỗ, không còn ảnh Lily',
              info['ava'] and all(s.startswith('leo_') for s in info['ava']) and info['imgs'] and not any('lily_' in s for s in info['imgs']), str(info['imgs'][:6]))
        check('Chữ trong phòng giáo viên: "Thầy Leo", không còn "Lily"', info['leo'] and not info['lily'], info['hero'][:80].replace('\n', ' '))
        lab = fr.evaluate("({ t: document.querySelector('#trOpenTopics > b').textContent, g: document.querySelector('#trOpenGrammar > b').textContent })")
        check('Đang là Thầy Leo: nút "Trò chuyện với thầy Leo theo chủ đề" và "Học ngữ pháp với thầy Leo"',
              lab['t'] == 'Trò chuyện với thầy Leo theo chủ đề' and lab['g'] == 'Học ngữ pháp với thầy Leo', str(lab))
        page.wait_for_timeout(300); page.screenshot(path=str(e2e.SHOTS / 'teacher_leo_home.png'))
        fr.evaluate("TeacherRoom.openGrammar()"); page.wait_for_timeout(500)
        fr.click('#trGrammar .tr-teach'); page.wait_for_timeout(400)
        names = fr.evaluate("[...document.querySelectorAll('#trVoiceSheet .tr-who b')].map(b => b.textContent)")
        row = fr.evaluate("(document.querySelector('#trGrammar .tr-teach') || {}).textContent || ''")
        check('Mở lại bảng khi đang là Leo: vẫn hiện đúng "Cô Lily" và "Thầy Leo" (không bị đổi chữ), dòng ghi "Thầy Leo · giọng Puck"',
              names == ['Cô Lily', 'Thầy Leo'] and 'Thầy Leo · giọng Puck' in row, f'{names} | {row[:40]}')
        fr.evaluate("document.querySelector('#trVoiceSheet [data-close]').click()"); page.wait_for_timeout(400)
        fr.evaluate("document.querySelectorAll('.tr-sheet').forEach(s => s.hidden = true)")
        fr.evaluate("TeacherRoom.show('call')"); page.wait_for_timeout(500)
        call = fr.evaluate("[...document.querySelectorAll('#trHalo img')].map(i => i.getAttribute('src'))")
        check('Màn cuộc gọi: leo_idle (đang nghe) + leo_talk (đang nói) chồng nhau', call == ['leo_idle.webp', 'leo_talk.webp'], str(call))
        fr.evaluate("document.getElementById('trHalo').classList.add('speaking')"); page.wait_for_timeout(300)
        op = fr.evaluate("getComputedStyle(document.querySelector('#trHalo .ava-talk')).opacity")
        check('Khi giáo viên nói (.speaking) → hiện leo_talk (mấp máy môi)', op == '1', op)
        page.screenshot(path=str(e2e.SHOTS / 'teacher_leo_call.png'))
        fr.evaluate("document.getElementById('trHalo').classList.remove('speaking'); TeacherRoom.show('home')")

        page.evaluate("""window.__hdr = null; (() => { const f = AppHost.apiFetch; AppHost.apiFetch = (req) => { if (/\\/api\\/vip\\/access/.test(req.url)) window.__hdr = req.headers['x-app-teacher']; return f(req); }; })()""")
        fr.evaluate("fetch('/api/vip/access').catch(() => {})"); page.wait_for_timeout(800)
        check('Yêu cầu /api/ của trang mang header X-App-Teacher = leo:Puck', page.evaluate('window.__hdr') == 'leo:Puck', str(page.evaluate('window.__hdr')))
        title_img = page.evaluate("(document.querySelector('#waTitle img') || {}).getAttribute?.('src') || ''")
        page.click('#waClose'); page.wait_for_timeout(500)
        card = page.evaluate("({ src: document.querySelector('.teacher-card img.t-ava').getAttribute('src'), txt: document.querySelector('.teacher-card').innerText })")
        check('Vỏ app: thẻ giáo viên Trang chủ đổi sang ảnh Leo + "Nói chuyện với thầy Leo"; tiêu đề trang dùng ảnh Leo',
              'leo_idle' in card['src'] and 'thầy Leo' in card['txt'] and 'leo_avatar' in title_img, f"title_img={title_img!r}")
        page.screenshot(path=str(e2e.SHOTS / 'teacher_leo_shell.png'))
        page.evaluate("AppGuide('tutor')"); page.wait_for_timeout(800)
        g = page.evaluate("document.getElementById('guideBody').textContent")
        check('Hướng dẫn (nói về cả hai giáo viên) không bị đổi chữ khi đang là Leo', 'với Cô Lily hoặc Thầy Leo' in g, g[g.find('Gặp giáo viên'):][:140].replace('\n', ' '))
        page.evaluate("AppNav.show('home')"); page.wait_for_timeout(300)
        page.evaluate("localStorage.setItem('vz_teacher', JSON.stringify({ t: 'lily', v: { lily: 'Kore', leo: 'Puck' } })); AppHost.teacherChanged()")
        page.wait_for_timeout(300)
        card = page.evaluate("({ src: document.querySelector('.teacher-card img.t-ava').getAttribute('src'), txt: document.querySelector('.teacher-card').innerText })")
        check('Chọn lại Cô Lily → vỏ app đổi về ảnh + tên Lily (giọng Leo vẫn nhớ Puck)', 'lily_idle' in card['src'] and 'cô Lily' in card['txt'], str(card))

        check('Chọn giáo viên/giọng (Lily + Leo) không gọi TTS: tổng 0 yêu cầu', len(tts_req) == 0, f'{len(tts_req)} yêu cầu TTS')
        bad = [e for e in errs if 'favicon' not in e]
        check('Không lỗi JS', not bad, '; '.join(bad)[:300])
        b.close()

    ok = sum(1 for _, x in results if x)
    print(f'\n{ok}/{len(results)} kiểm tra đạt')
    sys.exit(0 if ok == len(results) else 1)


if __name__ == '__main__':
    main()
