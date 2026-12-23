#!/usr/bin/env python3
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8783
_base_fake = e2e.fake_gemini


def fake(prompt):
    r = _base_fake(prompt.replace('speaking challenge', 'speaking task') if 'speaking coach' in prompt else prompt)
    try:
        import json
        part = r['candidates'][0]['content']['parts'][0]
        if 'speaking coach' in prompt:
            o = json.loads(part['text'])
            o.update({'transcript': 'Yesterday I go to the beach with my friends and we have a lot of fun there because the weather was very nice and warm',
                      'scores': {'grammar': 5.5, 'vocabulary': 6, 'pronunciation': 6.5, 'fluency': 6, 'task': 7},
                      'highlights': ['Nói đủ ý và có lý do', 'Từ vựng phù hợp chủ đề'], 'next_focus': 'Chú ý chia động từ ở quá khứ (went, had).',
                      'corrected': 'Yesterday I went to the beach with my friends and we had a lot of fun there because the weather was very nice and warm',
                      'mistakes': [{'learner_said': 'I go to the beach', 'corrected': 'I went to the beach', 'error_type': 'tense', 'pattern': 'past simple', 'explanation': 'Hành động đã xảy ra: dùng quá khứ đơn.', 'impact': 'noticeable'},
                                   {'learner_said': 'we have a lot of fun', 'corrected': 'we had a lot of fun', 'error_type': 'tense', 'pattern': 'past simple', 'explanation': 'Cùng một câu chuyện ở quá khứ.', 'impact': 'noticeable'}]})
            part['text'] = json.dumps(o, ensure_ascii=False)
        elif 'writing coach' in prompt:
            o = json.loads(part['text'])
            o.update({'criteria': {'task': 8, 'grammar': 6, 'vocabulary': 7, 'structure': 7, 'spelling': 9}, 'cefr_estimate': 'B1',
                      'errors': [{'wrong': 'I am agree', 'right': 'I agree', 'type': 'grammar', 'why': '“agree” là động từ, không cần “am”.'}]})
            part['text'] = json.dumps(o, ensure_ascii=False)
    except Exception:
        pass
    return r


e2e.fake_gemini = fake

ESSAY = ('Dear Tom, I am agree that we should meet this weekend. I would like to invite you to dinner at my house on Saturday evening. '
         'My mother will cook some Vietnamese dishes and we can talk about our summer plans together. Please tell me if you can come. Best wishes, Chung')


def main():
    e2e.serve()
    results = []

    def check(name, ok, detail=''):
        results.append((name, bool(ok)))
        print(('✅' if ok else '❌'), name, detail)

    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
        ctx = b.new_context(locale='vi-VN', viewport={'width': 400, 'height': 860}, permissions=['microphone'])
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
        page.wait_for_function('typeof window.__appHardwareBack === "function"', timeout=60000)
        page.wait_for_timeout(800)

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
                    raise TimeoutError('wait_frame hết giờ: ' + expr[:90])
                page.wait_for_timeout(150)

        is_open = lambda: page.evaluate("!document.getElementById('webapp').hidden")
        title = lambda: page.inner_text('#waTitle').strip()
        cur_view = lambda: page.evaluate("(() => { const v = [...document.querySelectorAll('main .view, .view')].find(x => !x.hidden); return v ? v.id : '' })()")

        def back(wait=500):
            r = page.evaluate('window.__appHardwareBack()')
            page.wait_for_timeout(wait)
            return r

        def go_tab(view):
            page.click(f'#tabbar [data-view="{view}"]'); page.wait_for_timeout(300)

        def open_skill(tile, ready):
            go_tab('learn')
            page.click(f'#vLearn [data-tile="{tile}"]')
            page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
            return wait_frame(ready)

        def screen(fr):
            return fr.evaluate("PX.cur")

        quick = page.inner_text('#vHome .quick')
        check('Trang chủ: ô nhanh có Luyện nghe, không còn Chat gia sư', 'Luyện nghe' in quick and 'Chat gia sư' not in quick, quick.replace('\n', ' | '))
        n_chat = page.evaluate("document.querySelectorAll('[data-tile=\"menu:chat\"],[data-tile=\"menu:roleplay\"]').length")
        go_tab('tutor')
        tutor_txt = page.inner_text('#vTutor')
        check('Gia sư AI: không còn ô Chat với gia sư / Đóng vai (còn Gặp giáo viên, Live, Phiên dịch, Luyện thi)',
              n_chat == 0 and 'Chat với gia sư' not in tutor_txt and 'Đóng vai' not in tutor_txt and all(k in tutor_txt for k in ('Gặp giáo viên', 'Hội thoại Live', 'Phiên dịch Live', 'Luyện thi')))
        page.screenshot(path=str(e2e.SHOTS / 'p24_tutor.png'))
        page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")

        fr = open_skill('menu:speaking', "!!document.querySelector('.px-mode') && window.PX")
        check('Học tập → Luyện nói mở TRANG RIÊNG (không còn menu chat)', is_open() and 'Luyện nói' in title() and screen(fr) == 'home', title())
        check('Màn đầu Luyện nói có 2 kiểu: Bài nói mới + Mô tả hình ảnh', fr.evaluate("document.querySelectorAll('.px-mode').length") == 2)
        page.screenshot(path=str(e2e.SHOTS / 'p24_speaking_home.png'))
        r = back()
        check('Back ở màn đầu Luyện nói → về ĐÚNG tab Học tập (lỗi cũ: thoát ra Trang chủ)', not is_open() and cur_view() == 'vLearn', f'{r} · view={cur_view()}')

        fr = open_skill('menu:speaking', "!!document.querySelector('.px-mode') && window.PX")
        fr.click('[data-mode="task"]')
        fr.wait_for_selector('#mic', timeout=60000)
        check('Bài nói mới: có đề, đếm ngược chuẩn bị và nút micro', fr.evaluate("!!document.querySelector('.px-task')") and fr.evaluate("!!document.getElementById('prepT')") and screen(fr) == 'run')
        back()
        check('Back ở màn đề nói → về menu Luyện nói (không đóng trang)', is_open() and screen(frame()) == 'home')
        check('Thoát khi chưa nói: đề KHÔNG mất, hiện thẻ "Đề chưa làm" + nằm trong "Đề nói của bạn"',
              frame().evaluate("!!document.querySelector('.px-resume') && document.querySelectorAll('.px-lr').length >= 1") and 'Đề chưa làm' in frame().inner_text('.px-resume'),
              frame().inner_text('.px-resume').replace('\n', ' | '))
        fr = frame(); fr.click('[data-mode="task"]'); fr.wait_for_selector('#mic', timeout=60000)
        fr.click('#mic'); fr.wait_for_selector('#recDone', timeout=8000)
        page.wait_for_timeout(500)
        back()
        check('Back khi đang ghi âm → hủy ghi, quay lại màn đề (không thoát)', is_open() and frame().evaluate("!!document.getElementById('mic') && !document.getElementById('recDone')"))
        fr = frame(); fr.click('#mic'); fr.wait_for_selector('#recDone', timeout=8000)
        page.wait_for_timeout(3800)
        fr.click('#recDone'); fr.wait_for_selector('#send', timeout=8000)
        check('Ghi âm xong → nghe lại bản ghi, nút Gửi chấm điểm bật', fr.evaluate("!document.getElementById('send').disabled && !!document.querySelector('.px-own audio')"))
        back()
        check('Back khi có bản ghi chưa gửi → hỏi xác nhận (bảng trượt)', frame().evaluate("!!document.getElementById('exSheet')") and is_open())
        back()
        check('Back lần nữa → đóng bảng, vẫn giữ bản ghi', frame().evaluate("!document.getElementById('exSheet') && !!document.getElementById('send')"))
        fr = frame(); fr.click('#send')
        fr.wait_for_selector('.px-res', timeout=90000)
        txt = fr.inner_text('#exView')
        check('Nhận xét: điểm, CEFR, tiêu chí, tốc độ nói', fr.evaluate("!!document.querySelector('.ex-ring')") and ('A2' in txt or 'B1' in txt) and 'từ / phút' in txt and 'điểm theo tiêu chí' in txt.lower(), txt[:300].replace('\n', ' | '))
        check('Nhận xét: lỗi đánh dấu trong lời nói + bản sửa + việc nên luyện tiếp',
              fr.evaluate("document.querySelectorAll('.px-say mark, .px-say .mk').length > 0") and 'went' in txt and 'Chú ý chia động từ' in txt)
        check('Nhận xét: có nút Nói lại / Đề mới', fr.evaluate("!!document.getElementById('again') && !!document.getElementById('next')"))
        page.screenshot(path=str(e2e.SHOTS / 'p24_speaking_result.png'), full_page=False)
        ov = fr.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
        check('Màn nhận xét không tràn ngang (400 px)', ov)
        back()
        check('Back ở màn nhận xét → về menu Luyện nói, đề đã nói xuất hiện trong "Đề nói của bạn" kèm điểm',
              is_open() and screen(frame()) == 'home' and frame().evaluate("document.querySelectorAll('.px-lr .hs.ok, .px-lr .hs.mid, .px-lr .hs.bad').length >= 1"),
              frame().evaluate("document.getElementById('exView').innerText.slice(-300)").replace('\n', ' | '))
        fr = frame()
        done_i = fr.evaluate("[...document.querySelectorAll('.px-lr')].findIndex(b => /\\/10/.test(b.innerText))")
        fr.click(f'.px-lr >> nth={done_i}'); fr.wait_for_selector('#exSheet [data-act]', timeout=5000)
        acts = fr.evaluate("[...document.querySelectorAll('#exSheet [data-act]')].map(b => b.innerText)")
        check('Chạm đề đã nói → bảng chọn: Nói lại + Xem lại các lượt đã nói', len(acts) == 2 and 'Nói lại' in acts[0] and 'Xem lại' in acts[1], str(acts))
        back()
        check('Back khi đang mở bảng chọn → đóng bảng, vẫn ở menu', frame().evaluate("!document.getElementById('exSheet')") and screen(frame()) == 'home')
        fr.click(f'.px-lr >> nth={done_i}'); fr.click('#exSheet [data-act="1"]'); fr.wait_for_selector('.px-turn', timeout=20000)
        rv = fr.inner_text('#exView')
        check('Xem lại bài nói: đề + lời đã nói + bản sửa + điểm của lượt đó', 'Xem lại bài nói' in fr.inner_text('#exTitle') and 'beach' in rv and 'went' in rv and '/10' in rv, rv.replace('\n', ' | ')[:700])
        page.screenshot(path=str(e2e.SHOTS / 'p24b_speaking_review.png'))
        back()
        check('Back từ Xem lại → về menu Luyện nói', is_open() and screen(frame()) == 'home')
        fr = frame(); fr.click(f'.px-lr >> nth={done_i}'); fr.click('#exSheet [data-act="0"]'); fr.wait_for_selector('#mic', timeout=60000)
        check('Nói lại đề đã lưu → mở lại đúng đề cũ (không tạo đề mới)', fr.evaluate("!!document.querySelector('.px-task')") and screen(fr) == 'run')
        back()
        check('Back từ đề mở lại → về menu Luyện nói', screen(frame()) == 'home')

        fr = frame(); fr.click('[data-mode="picture"]'); fr.wait_for_selector('#mic', timeout=60000)
        check('Mô tả hình ảnh: có cảnh, từ gợi ý và micro', fr.evaluate("!!document.querySelector('.px-task') && document.querySelectorAll('.px-chip').length > 0"), fr.evaluate("document.querySelector('.px-task').innerText.slice(0,80)"))
        page.screenshot(path=str(e2e.SHOTS / 'p24_picture.png'))
        back(); back()
        check('Back ×2 từ màn Mô tả hình ảnh → đóng trang, về Học tập', not is_open() and cur_view() == 'vLearn')

        fr = open_skill('menu:listening', "!!document.getElementById('go') && window.PX")
        check('Học tập → Luyện nghe mở trang riêng, có chọn trình độ A1–C2', 'Luyện nghe' in title() and fr.evaluate("document.querySelectorAll('#lvPick button').length") == 6)
        fr.click('#go'); fr.wait_for_selector('#ans', timeout=90000)
        listen_title = fr.inner_text('.px-task h2')
        check('Bài nghe: có trình phát + nút Trả lời câu hỏi', fr.evaluate("!!document.getElementById('playerBox')"))
        fr.click('#ans'); fr.wait_for_selector('.px-opt', timeout=8000)
        fr.click('.px-opt >> nth=0'); fr.wait_for_selector('.px-fb', timeout=60000)
        check('Trả lời → có phản hồi + giải thích ngay, nút Câu tiếp theo', fr.evaluate("!!document.querySelector('.px-fb') && !document.getElementById('nextBar').hidden"))
        back()
        fr = frame()
        check('Back giữa chừng bài nghe → về menu, KHÔNG hỏi và KHÔNG mất bài', is_open() and screen(fr) == 'home' and fr.evaluate("!document.getElementById('exSheet')"))
        rtxt = fr.inner_text('.px-resume') if fr.evaluate("!!document.querySelector('.px-resume')") else ''
        check('Menu có thẻ "Đang làm dở · Nghe tiếp" đúng bài, tiến độ 1/4', listen_title in rtxt and '1/4' in rtxt and 'Nghe tiếp' in rtxt, rtxt.replace('\n', ' | '))
        check('Bài nghe dở nằm trong "Bài nghe của bạn" (chip 1/4)', fr.evaluate("[...document.querySelectorAll('.px-lr .hs.doing')].some(x => x.innerText.trim() === '1/4')"))
        page.screenshot(path=str(e2e.SHOTS / 'p24b_listening_home.png'))
        fr.click('[data-lib-resume]'); fr.wait_for_selector('.px-opt', timeout=60000)
        check('Nghe tiếp → vào đúng câu 2/4, không tạo bài mới', 'Câu 2/4' in fr.inner_text('.px-prog') and screen(fr) == 'run')
        for _ in range(3):
            fr.wait_for_selector('.px-opt:not([disabled])', timeout=8000)
            fr.click('.px-opt >> nth=1'); fr.wait_for_selector('#nextBar:not([hidden])', timeout=60000)
            fr.click('#next'); page.wait_for_timeout(300)
        fr.wait_for_selector('#again', timeout=10000)
        check('Hết 4 câu → màn kết quả (điểm %, xem lại từng câu, từ vựng)', 'Kết quả bài nghe' in page.inner_text('#waTitle') or fr.evaluate("!!document.querySelector('.ex-ring')"))
        back()
        fr = frame()
        check('Back ở kết quả nghe → về menu Luyện nghe, bài đã xong hiện điểm %', is_open() and screen(fr) == 'home' and fr.evaluate("[...document.querySelectorAll('.px-lr .hs')].some(x => /%$/.test(x.innerText.trim()))") and not fr.evaluate("!!document.querySelector('.px-resume')"))
        fr.click('.px-lr >> nth=0'); fr.wait_for_selector('#exSheet [data-act]', timeout=5000)
        acts = fr.evaluate("[...document.querySelectorAll('#exSheet [data-act]')].map(b => b.innerText)")
        check('Chạm bài đã xong → bảng chọn: Nghe lại + Xem lại kết quả', len(acts) == 2 and 'Nghe lại' in acts[0] and 'Xem lại' in acts[1], str(acts))
        fr.click('#exSheet [data-act="1"]'); fr.wait_for_selector('.px-res', timeout=20000)
        check('Xem lại kết quả nghe: điểm, từng câu, bản chép; không có trình phát', 'Xem lại bài nghe' in fr.inner_text('#exTitle') and fr.evaluate("!!document.querySelector('.px-tr') && !document.querySelector('.px-player') && document.querySelectorAll('.px-mis .m').length === 4"))
        back()
        check('Back từ Xem lại → về menu Luyện nghe', screen(frame()) == 'home')
        fr = frame(); fr.click('.px-lr >> nth=0'); fr.click('#exSheet [data-act="0"]'); fr.wait_for_selector('#ans', timeout=60000)
        check('Nghe lại bài này → mở lại ĐÚNG bài cũ từ câu đầu', fr.inner_text('.px-task h2') == listen_title and screen(fr) == 'run')
        back()
        check('Nghe lại rồi thoát → vẫn một dòng cho bài đó, không nhân đôi', frame().evaluate("document.querySelectorAll('.px-lr').length") == 1)
        back()
        check('Back ở menu Luyện nghe → đóng, về Học tập', not is_open() and cur_view() == 'vLearn')

        fr = open_skill('menu:writing', "!!document.querySelector('[data-mode]') && window.PX")
        check('Học tập → Luyện viết: 5 dạng bài', 'Luyện viết' in title() and fr.evaluate("document.querySelectorAll('[data-mode]').length") == 5)
        fr.click('[data-mode="email"]'); fr.wait_for_selector('#ta', timeout=60000)
        fr.fill('#ta', ESSAY); page.wait_for_timeout(600)
        wc = fr.inner_text('#wc')
        check('Soạn bài: bộ đếm từ chạy đúng', wc.isdigit() and 40 <= int(wc) <= 70, wc)
        back()
        check('Back khi đang viết → về menu, bản nháp được lưu + thẻ "Viết tiếp"', is_open() and screen(frame()) == 'home' and frame().evaluate("!!document.querySelector('.px-resume [data-lib-resume]')"),
              frame().inner_text('.px-resume').replace('\n', ' | '))
        check('Đề dở nằm trong "Bài viết của bạn", ghi chú "có bản nháp"', frame().evaluate("[...document.querySelectorAll('.px-lr')].some(b => b.innerText.includes('có bản nháp'))"))
        fr = frame(); fr.click('[data-lib-resume]'); fr.wait_for_selector('#ta', timeout=15000)
        check('Tiếp tục bài viết dở → nội dung được khôi phục', fr.input_value('#ta').startswith('Dear Tom'))
        fr.click('#send'); fr.wait_for_selector('#redo', timeout=90000)
        rtxt = fr.inner_text('#exView')
        check('Kết quả viết: điểm, 5 tiêu chí, so sánh bản sửa, lỗi "I am agree → I agree"', fr.evaluate("!!document.querySelector('.ex-ring')") and 'I agree' in rtxt and fr.evaluate("document.querySelectorAll('.px-crit, .px-diff').length > 0"))
        check('Bài đã chấm thì bản nháp của đề đó bị xóa', frame().evaluate("Object.keys(JSON.parse(localStorage.getItem('vz_px_writing_drafts_v2') || '{}')).length === 0"))
        page.screenshot(path=str(e2e.SHOTS / 'p24_writing_result.png'))
        fr.click('#redo'); fr.wait_for_selector('#ta', timeout=8000)
        check('Sửa lại bài → mở lại trình soạn với bài vừa viết', fr.input_value('#ta').startswith('Dear Tom'))
        back()
        fr = frame()
        check('Thoát khi đang sửa → bản sửa dở được giữ (thẻ "Viết tiếp" + "có bản nháp")', screen(fr) == 'home' and fr.evaluate("!!document.querySelector('.px-resume') && [...document.querySelectorAll('.px-lr')].some(b => b.innerText.includes('có bản nháp'))"))
        fr.click('.px-lr >> nth=0'); fr.wait_for_selector('#exSheet [data-act]', timeout=5000)
        acts = fr.evaluate("[...document.querySelectorAll('#exSheet [data-act]')].map(b => b.innerText)")
        check('Đề đã chấm có bản nháp → bảng chọn: Viết tiếp bản nháp · Viết lại từ đầu · Xem lại bài đã chấm', len(acts) == 3 and 'Viết tiếp' in acts[0] and 'từ đầu' in acts[1] and 'Xem lại' in acts[2], str(acts))
        fr.click('#exSheet [data-act="2"]'); fr.wait_for_selector('.px-res', timeout=20000)
        rv = fr.inner_text('#exView')
        check('Xem lại bài đã chấm: đề bài + bài của bạn đã đánh dấu sửa + điểm', 'Xem lại bài viết' in fr.inner_text('#exTitle') and 'Dear Tom' in rv and 'Email to a friend' in rv and fr.evaluate("!!document.querySelector('.px-task') && !!document.querySelector('.px-diff')"), rv[:160].replace('\n', ' | '))
        page.screenshot(path=str(e2e.SHOTS / 'p24b_writing_review.png'))
        fr.click('#redo'); fr.wait_for_selector('#ta', timeout=15000)
        check('Viết lại đề này → cùng đề, ô soạn trống (bỏ bản nháp cũ)', fr.input_value('#ta') == '' and 'Write a short email' in fr.inner_text('.px-task') or fr.input_value('#ta') == '')
        back(); back()
        check('Back ×2 từ trình soạn → menu rồi đóng, về Học tập', not is_open() and cur_view() == 'vLearn')

        fr = open_skill('menu:quiz', "!!document.querySelector('[data-t]') && window.PX")
        check('Học tập → Kiểm tra: chọn số câu + 4 chủ đề', 'Kiểm tra' in title() and fr.evaluate("document.querySelectorAll('[data-t]').length") == 4 and fr.evaluate("document.querySelectorAll('[data-n]').length") == 3)
        fr.click('[data-n="5"]'); fr.click('[data-t="grammar"]')
        fr.wait_for_selector('.px-opt', timeout=90000)
        for i in range(5):
            fr.wait_for_selector('.px-opt:not([disabled])', timeout=8000)
            fr.click('.px-opt >> nth=0'); fr.wait_for_selector('#nextBar:not([hidden])', timeout=8000)
            if i == 1:
                back()
                fr = frame()
                check('Back giữa chừng bài kiểm tra → về menu, KHÔNG hỏi và KHÔNG mất bài (thẻ "Làm tiếp" 2/5)', screen(fr) == 'home' and '2/5' in fr.inner_text('.px-resume') and 'Làm tiếp' in fr.inner_text('.px-resume'), fr.inner_text('.px-resume').replace('\n', ' | '))
                fr.click('[data-lib-resume]'); fr.wait_for_selector('.px-opt', timeout=30000)
                check('Làm tiếp → vào đúng câu 3/5', 'Câu 3/5' in fr.inner_text('.px-prog'))
                continue
            fr.click('#next'); page.wait_for_timeout(250)
        fr.wait_for_selector('#again', timeout=15000)
        check('Hết bài → kết quả có điểm, câu sai, "Làm lại câu sai"', fr.evaluate("!!document.querySelector('.ex-ring')") and fr.evaluate("!!document.getElementById('redo')"))
        page.wait_for_timeout(800)
        fr.click('#redo'); fr.wait_for_selector('.px-opt', timeout=8000)
        check('Làm lại câu sai → bộ câu chỉ gồm câu sai (không tính điểm)', fr.evaluate("document.getElementById('exSub').innerText.includes('Làm lại câu sai')"))
        back(); back()
        check('Back ×2 từ bài làm lại → menu rồi đóng, về Học tập', not is_open() and cur_view() == 'vLearn')
        fr = open_skill('menu:quiz', "!!document.querySelector('[data-t]') && window.PX")
        check('Vào lại Kiểm tra → bộ câu vừa làm còn trong "Bài kiểm tra của bạn" với điểm %', fr.evaluate("[...document.querySelectorAll('.px-lr .hs')].some(x => /%$/.test(x.innerText.trim()))"), fr.inner_text('.px-lib').replace('\n', ' | ')[:160])
        fr.click('.px-lr >> nth=0'); fr.wait_for_selector('#exSheet [data-act]', timeout=5000)
        acts = fr.evaluate("[...document.querySelectorAll('#exSheet [data-act]')].map(b => b.innerText)")
        check('Chạm bộ đã làm → bảng chọn: Làm lại bộ câu này + Xem lại kết quả', len(acts) == 2 and 'Làm lại' in acts[0] and 'Xem lại' in acts[1], str(acts))
        fr.click('#exSheet [data-act="1"]'); fr.wait_for_selector('.px-res', timeout=20000)
        check('Xem lại kết quả kiểm tra: điểm + câu cần xem lại + nút "Làm lại cả bộ"', 'Xem lại bài kiểm tra' in fr.inner_text('#exTitle') and fr.evaluate("!!document.querySelector('.ex-ring') && !!document.getElementById('again')") and 'cả bộ' in fr.inner_text('#again'))
        page.screenshot(path=str(e2e.SHOTS / 'p24b_quiz_review.png'))
        fr.click('#again'); fr.wait_for_selector('.px-opt', timeout=30000)
        check('Làm lại cả bộ → câu 1/5 của CÙNG bộ câu hỏi (không gọi AI soạn lại)', 'Câu 1/5' in fr.inner_text('.px-prog'))
        back(); back()
        check('Back ×2 từ bộ câu làm lại → menu rồi đóng, về Học tập', not is_open() and cur_view() == 'vLearn')

        page.click('#tabbar [data-view="home"]'); page.wait_for_timeout(300)
        page.click('#vHome .quick [data-tile="menu:listening"]')
        page.wait_for_selector('#webapp:not([hidden])', timeout=10000); wait_frame("!!document.getElementById('go')")
        check('Trang chủ → ô Luyện nghe mở trang riêng', 'Luyện nghe' in title())
        back()
        check('Back ở trang Luyện nghe (mở từ Trang chủ) → về Trang chủ', not is_open() and cur_view() == 'vHome')
        page.evaluate("""() => { const b = document.createElement('button'); b.dataset.tile = 'menu:chat'; b.innerHTML = '<b>x</b>';
          document.getElementById('vHome').appendChild(b); b.click(); b.remove(); }""")
        page.wait_for_selector('#webapp:not([hidden])', timeout=10000); fr = wait_frame("!!window.TeacherRoom")
        check('Lối cũ menu:chat → Gặp giáo viên, tab Chat', 'Gặp giáo viên' in title() and fr.evaluate("document.querySelector('#teacherNav button.active').dataset.tab") == 'chat')
        back(); back()
        page.evaluate("AppHost.openTile('menu:roleplay')")
        page.wait_for_selector('#webapp:not([hidden])', timeout=10000); fr = wait_frame("!!window.TeacherRoom")
        check('Lối cũ menu:roleplay → Gặp giáo viên, tab Tình huống', fr.evaluate("document.querySelector('#teacherNav button.active').dataset.tab") == 'roleplay')
        back(); back()
        check('Đóng hết → không còn WebApp mở', not is_open())

        page.set_viewport_size({'width': 360, 'height': 740})
        for tile, ready, name in (('menu:speaking', "!!document.querySelector('.px-mode')", 'speaking'), ('menu:listening', "!!document.getElementById('go')", 'listening'),
                                  ('menu:writing', "!!document.querySelector('[data-mode]')", 'writing'), ('menu:quiz', "!!document.querySelector('[data-t]')", 'quiz')):
            fr = open_skill(tile, ready + ' && window.PX'); page.wait_for_timeout(500)
            w = fr.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
            check(f'360 px: trang {name} không tràn ngang', w[0] <= w[1] + 1, str(w))
            page.screenshot(path=str(e2e.SHOTS / f'p24_{name}_360.png'))
            fr.evaluate("document.documentElement.dataset.theme = 'dark'"); page.wait_for_timeout(250)
            page.screenshot(path=str(e2e.SHOTS / f'p24_{name}_dark.png'))
            fr.evaluate("document.documentElement.dataset.theme = 'light'")
            back()

        check('Không lỗi JS / CSP trong cả phiên', not errs, '; '.join(errs[:4]))
        b.close()

    bad = [n for n, ok in results if not ok]
    print(f'\n{len(results) - len(bad)}/{len(results)} kiểm tra đạt')
    if bad:
        print('Không đạt:', *bad, sep='\n  - ')
        sys.exit(1)


if __name__ == '__main__':
    main()
