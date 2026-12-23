#!/usr/bin/env python3
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8783

LESSON_START = {
    'phase': 'Nền tảng', 'topic': 'Giới thiệu bản thân', 'skill': 'speaking',
    'teacher_message_vi': 'Chào bạn! Hôm nay mình luyện cách giới thiệu bản thân thật tự nhiên nhé.',
    'explanation_vi': 'Khi giới thiệu tên, người bản xứ hay dùng "I\'m…" thay cho "My name is…" vì nghe thân thiện hơn.',
    'english_focus': "I'm + tên. Nice to meet you.",
    'examples': ["Hi, I'm Lan. Nice to meet you.", "I'm from Hanoi."],
    'task': 'Hãy viết 1 câu giới thiệu tên và quê của bạn bằng tiếng Anh.', 'task_type': 'text',
    'choices': [], 'correct_answer': '', 'correction': {'has_error': False}, 'score': 0,
    'result': '', 'next_action': '', 'should_repeat': False, 'finished': False,
}
LESSON_ANSWER = {
    'phase': 'Nền tảng', 'topic': 'Giới thiệu bản thân', 'skill': 'grammar',
    'teacher_message_vi': 'Bạn làm gần đúng rồi! Giờ mình kiểm tra lại điểm vừa sai nhé.',
    'explanation_vi': 'Sau "I" luôn dùng "am", không dùng "is".',
    'english_focus': 'I am / I\'m', 'examples': ["I'm Chung.", "I'm from Hue."],
    'task': 'Chọn câu đúng:', 'task_type': 'choice', 'choices': ["I is Chung.", "I'm Chung."], 'correct_answer': "I'm Chung.",
    'correction': {'has_error': True, 'wrong': 'I is Chung from Hue.', 'correct': "I'm Chung. I'm from Hue.", 'explanation': 'Chủ ngữ "I" đi với "am".', 'error_type': 'grammar', 'pattern': 'be-agreement'},
    'score': 60, 'result': 'Bạn đã dùng đúng thứ tự câu, chỉ sai động từ "to be".', 'next_action': 'Làm câu chọn đáp án để chắc điểm này.',
    'should_repeat': True, 'finished': False,
}
_orig_fake = e2e.fake_gemini


def fake(prompt):
    if 'This is a real lesson' in prompt:
        return e2e.text_reply(LESSON_ANSWER if 'Request type: answer' in prompt else LESSON_START)
    return _orig_fake(prompt)


e2e.fake_gemini = fake


def wait_js(target, expr, timeout=20000):
    import time
    end = time.time() + timeout / 1000
    while not target.evaluate(expr):
        if time.time() > end:
            raise TimeoutError('wait_js hết giờ: ' + expr[:90])
        time.sleep(0.15)


def shot(page, fr, name):
    h = fr.evaluate('document.documentElement.scrollHeight')
    page.set_viewport_size({'width': 400, 'height': min(max(860, h + 80), 4000)})
    fr.evaluate('window.scrollTo(0, 0)')
    page.wait_for_timeout(400)
    page.screenshot(path=str(e2e.SHOTS / name))
    page.set_viewport_size({'width': 400, 'height': 860})


LAYOUT_JS = """(() => {
  const L = document.getElementById('trLesson');
  const imgs = [...L.querySelectorAll('img')].filter(i => i.offsetParent !== null).map(i => { const r = i.getBoundingClientRect(); return Math.round(Math.max(r.width, r.height)); });
  const ava = L.querySelector('.tr-say .tr-say-ava'), bub = L.querySelector('.tr-say .tr-bubble');
  let overlap = false;
  if (ava && bub) { const a = ava.getBoundingClientRect(), b = bub.getBoundingClientRect();
    overlap = a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; }
  const sa = ava ? ava.getBoundingClientRect() : { width: 0, height: 0 };
  const de = document.documentElement;
  return { maxImg: imgs.length ? Math.max(...imgs) : 0, nImg: imgs.length, avaW: Math.round(sa.width), avaH: Math.round(sa.height), overlap,
           overflowX: de.scrollWidth > de.clientWidth + 1 };
})()"""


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
        page.evaluate("""(u) => { const b = document.createElement('button'); b.dataset.webapp = u; b.innerHTML = '<b>x</b>'; document.getElementById('vHome').appendChild(b); b.click(); b.remove(); }""", '/webapp/vip?teacher=1')
        page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
        fr = None
        for _ in range(150):
            fr = next((f for f in page.frames if f != page.main_frame and '/webapp/vip' in f.url), None)
            if fr:
                try:
                    if fr.evaluate('document.readyState') == 'complete' and fr.evaluate('!!window.TeacherRoom'):
                        break
                except Exception:
                    pass
            page.wait_for_timeout(200)
        page.wait_for_timeout(800)

        secs = fr.evaluate("[...document.querySelectorAll('#trHome .tr-sec b')].map(x => x.textContent.trim())")
        check('Trang chính có 4 mục đánh số theo thứ tự học', len(secs) == 4 and secs[0].startswith('1') and 'cách học' in secs[0] and secs[3].startswith('4'), str(secs))
        modes = fr.evaluate("[...document.querySelectorAll('#trHome .tr-modes > .tr-mode, #trHome .tr-mode-row > .tr-mode')].map(x => x.id)")
        check('① Chọn cách học: Trò chuyện theo chủ đề + Ngữ pháp, rồi Buổi học 1–1 bên dưới', modes == ['trOpenTopics', 'trOpenGrammar', 'teacherStart'], str(modes))
        rows = fr.evaluate("[...document.querySelectorAll('#trHome .tr-list .tr-row')].map(x => x.id)")
        check('② Củng cố: Ôn điểm yếu, Kiểm tra trình độ, Chọn mức học', rows == ['teacherReview', 'teacherReset', 'trOpenLevel'], str(rows))
        check('Không còn khối "Đã có nền tảng" trùng lặp trên trang chính', fr.evaluate("!document.querySelector('#trHome #teacherUpgradeBox')"))
        check('Trang chính không còn bảng trình độ (đã lên đầu trang Chọn chủ đề)', fr.evaluate("!document.querySelector('#trHome .tr-lvl')"))
        fr.click('#trOpenTopics')
        fr.wait_for_selector('#trPicker:not([hidden])', timeout=5000)
        top = fr.evaluate("""(() => { const p = document.getElementById('trPicker'); const box = p.querySelector('.tr-lvl.tr-lvl-top');
          return { n: box ? box.querySelectorAll('[data-live-lv]').length : 0, title: box ? box.querySelector('.tr-lvl-h').textContent : '',
                   first: !!box && !!box.previousElementSibling && box.previousElementSibling.classList.contains('tr-ph'),
                   auto: !!box && !!box.querySelector('[data-live-lv=""]'),
                   on: box ? [...box.querySelectorAll('[data-live-lv].on')].map(b => b.dataset.liveLv) : [],
                   user: window.LiveLevel ? LiveLevel.user() : '', prof: (typeof profile !== 'undefined' && profile.level) || '',
                   src: box && box.querySelector('.tr-lvl-src') ? box.querySelector('.tr-lvl-src').textContent : '',
                   teach: box && box.querySelector('.tr-teach') ? box.querySelector('.tr-teach').textContent : '',
                   hint: !!(box && box.querySelector('.tr-lvl-hint')) }; })()""")
        check('Chọn chủ đề trò chuyện: "Lựa chọn trình độ khi nói chuyện" ở hàng đầu, 6 nút A1…C2, không còn "Tự động"',
              top['n'] == 6 and not top['auto'] and 'Lựa chọn trình độ khi nói chuyện' in top['title'] and top['first'], json.dumps(top, ensure_ascii=False))
        check('Mặc định đang chọn đúng trình độ của người dùng; khung gọn: không còn dòng mô tả, có dòng "Cô Lily · giọng Aoede · Đổi"',
              top['prof'] and top['user'] == top['prof'] and top['on'] == [top['prof']] and not top['src'] and not top['hint']
              and 'Cô Lily' in top['teach'] and 'Aoede' in top['teach'] and 'Đổi' in top['teach'], json.dumps(top, ensure_ascii=False))
        page.wait_for_timeout(500)
        page.screenshot(path=str(e2e.SHOTS / 'teacher_picker_level_top.png'))
        page.keyboard.press('Escape')
        page.wait_for_timeout(200)
        shot(page, fr, 'teacher_home.png')

        fr.click('#trOpenLevel')
        fr.wait_for_selector('#trLevelSheet:not([hidden])', timeout=3000)
        check('Chọn mức học → bảng trượt có A2…C1 + Để giáo viên tự đánh giá', fr.evaluate("document.querySelectorAll('#trLevelSheet [data-teacher-level]').length") == 4 and fr.is_visible('#teacherUpgrade'))
        page.wait_for_timeout(300)
        page.screenshot(path=str(e2e.SHOTS / 'teacher_level_sheet.png'))
        page.keyboard.press('Escape')
        check('Esc đóng bảng chọn mức', fr.evaluate("document.getElementById('trLevelSheet').hidden"))

        fr.evaluate("TeacherRoom.show('lesson')")
        page.wait_for_timeout(200)
        check('Màn giới thiệu: có nút "Bắt đầu buổi học" + 4 bước chu trình', fr.is_visible('#trIntroGo') and fr.evaluate("document.querySelectorAll('#teacherLesson .tr-cycle li').length") == 4)
        check('Màn giới thiệu: ảnh giáo viên nằm trong khung tròn nhỏ', fr.evaluate(LAYOUT_JS.replace("L.querySelector('.tr-say .tr-say-ava')", "L.querySelector('.tr-intro-ava')"))['maxImg'] <= 64)
        shot(page, fr, 'teacher_lesson_intro.png')
        fr.click('#trIntroGo')
        wait_js(fr, "!document.getElementById('trTaskBox').classList.contains('hide')", 20000)
        page.wait_for_timeout(300)
        v = fr.evaluate("""(() => { const L = document.getElementById('teacherLesson');
          return { say: !!L.querySelector('.tr-say .tr-bubble'), focus: !!L.querySelector('.tr-focus'), ex: L.querySelectorAll('.tr-phrase').length,
            task: document.getElementById('trTask').innerText, ta: !document.getElementById('teacherAnswer').classList.contains('hide'),
            fb: document.getElementById('teacherFeedback').innerHTML.trim(), step: document.getElementById('trLsStep').textContent,
            sub: document.getElementById('trLsSub').textContent, oldTask: L.innerText.includes('Bài của bạn') }; })()""")
        check('Bước 1: lời giáo viên + Bài học (trọng tâm, 2 ví dụ) + Nhiệm vụ + ô viết', v['say'] and v['focus'] and v['ex'] == 2 and 'Nhiệm vụ' in v['task'] and v['ta'] and not v['oldTask'], json.dumps(v, ensure_ascii=False)[:300])
        check('Bước 1 chưa có nhận xét, thanh trên hiện "Bước 1" + chủ đề', v['fb'] == '' and v['step'] == 'Bước 1' and 'Giới thiệu' in v['sub'])
        shot(page, fr, 'teacher_lesson_step1.png')
        lay = fr.evaluate(LAYOUT_JS)
        check('Bước 1: ảnh giáo viên là khung tròn 40 px (không phình ra đè bài học)', lay['nImg'] >= 1 and lay['maxImg'] <= 64 and lay['avaW'] == 40 and lay['avaH'] == 40, json.dumps(lay))
        check('Bước 1: bong bóng lời giáo viên không bị ảnh đè, trang không tràn ngang', not lay['overlap'] and not lay['overflowX'], json.dumps(lay))
        check('Bước 1: chưa có dải số liệu; thanh đầu không còn ảnh thứ hai', fr.evaluate("document.getElementById('trLsStats').children.length === 0 && !document.querySelector('#trLesson .tr-bar [data-ava]')"))

        fr.fill('#teacherAnswer', 'I is Chung from Hue.')
        fr.click('#teacherSubmit')
        wait_js(fr, "!!document.querySelector('#teacherFeedback .tr-fb')", 20000)
        page.wait_for_timeout(300)
        v = fr.evaluate("""(() => { const st = document.querySelector('#trLesson .t-stage'); const kids = [...st.children].filter(x => x.offsetParent !== null).map(x => x.id);
          return { order: kids, score: (document.querySelector('.tr-fb .tr-score') || {}).textContent || '',
            fix: !!document.querySelector('.tr-fix .w') && !!document.querySelector('.tr-fix .r'), you: (document.querySelector('.tr-fb-you') || {}).textContent || '',
            choices: document.querySelectorAll('#teacherChoices button').length, ta: document.getElementById('teacherAnswer').classList.contains('hide'),
            submit: document.getElementById('teacherSubmit').classList.contains('hide'), step: document.getElementById('trLsStep').textContent,
            stats: document.getElementById('trLsStats').innerText, prog: document.getElementById('teacherProgress').innerHTML.slice(0, 40) }; })()""")
        check('Sau khi gửi: Nhận xét đứng TRƯỚC bài mới và nhiệm vụ', v['order'][:3] == ['teacherFeedback', 'teacherLesson', 'trTaskBox'], str(v['order']))
        check('Nhận xét có điểm 60/100, câu bạn trả lời, sai → đúng', v['score'].startswith('60') and 'I is Chung' in v['you'] and v['fix'], json.dumps(v, ensure_ascii=False)[:200])
        check('Bài chọn đáp án: chỉ hiện lựa chọn, ẩn ô viết và nút gửi', v['choices'] == 2 and v['ta'] and v['submit'])
        check('Bước 2 + số liệu buổi (Đúng 0/1, Điểm TB 60)', v['step'] == 'Bước 2' and '0/1' in v['stats'] and '60' in v['stats'], v['stats'])
        check('Dòng "bước tiếp" không bắt đầu bằng dòng trống', not v['prog'].lower().startswith('<br'), v['prog'])
        shot(page, fr, 'teacher_lesson_feedback.png')
        lay = fr.evaluate(LAYOUT_JS)
        check('Sau khi gửi: ảnh vẫn nhỏ, không đè, không tràn ngang', lay['maxImg'] <= 64 and not lay['overlap'] and not lay['overflowX'], json.dumps(lay))
        v = fr.evaluate("""(() => ({ tiles: document.querySelectorAll('#trLsStats .tr-lst').length,
          ring: getComputedStyle(document.querySelector('.tr-fb .tr-score')).getPropertyValue('--p').trim(),
          badges: [...document.querySelectorAll('#teacherChoices .tr-opt-k')].map(x => x.textContent).join(''),
          nums: [...document.querySelectorAll('#trLesson .tr-n')].map(x => x.textContent).join(''),
          pg: document.querySelectorAll('#teacherProgress .tr-pg').length }))()""")
        check('Số liệu buổi là 3 ô; vòng điểm tô theo 60 %; đáp án có chữ A, B', v['tiles'] == 3 and v['ring'] == '60' and v['badges'] == 'AB', json.dumps(v))
        check('Đánh số mục: 1 nhận xét → 2 bài học → 3 nhiệm vụ; ghi chú lưu hồ sơ tách từng dòng', v['nums'] == '123' and v['pg'] >= 1, json.dumps(v))

        check('Màn buổi học tập trung: ẩn thanh tab, thanh buổi học dính trên cùng', not fr.is_visible('#teacherNav') and fr.evaluate("getComputedStyle(document.querySelector('#trLesson .tr-bar')).position") == 'sticky')
        fr.click('[data-tr-home]')
        page.wait_for_timeout(300)
        check('Về phòng giáo viên → thanh tab hiện lại', fr.is_visible('#teacherNav'))
        check('Về phòng giáo viên → hiện "Tiếp tục cuộc gọi đang dở" ở đầu', fr.is_visible('#trResume'))
        fr.click('#trResume')
        page.wait_for_timeout(300)
        check('Tiếp tục → mở lại đúng nhiệm vụ đang làm', 'Chọn câu đúng' in fr.evaluate("document.getElementById('trTask').innerText") and fr.evaluate("document.querySelectorAll('#teacherChoices button').length") == 2)
        fr.evaluate("TeacherRoom.onLessonStep('start')")
        page.wait_for_timeout(200)
        lay = fr.evaluate(LAYOUT_JS)
        check('Đang soạn bài: ảnh giáo viên ≤ 64 px, có khung chờ (skeleton), không tràn ngang', lay['maxImg'] <= 64 and lay['nImg'] >= 1 and not lay['overflowX']
              and fr.evaluate("!!document.querySelector('#teacherLesson .tr-typing .tr-dots') && !!document.querySelector('#teacherLesson .tr-skel')"), json.dumps(lay))
        fr.evaluate("TeacherRoom.onLessonStep('answer')")
        page.wait_for_timeout(200)
        check('Đang chấm bài: có hàng "đang chấm" với ảnh nhỏ', fr.evaluate("!!document.querySelector('#teacherFeedback .tr-typing') && document.querySelector('#teacherFeedback .tr-mini-ava').getBoundingClientRect().width <= 64"))
        fr.evaluate("TeacherRoom.onLessonError('start')")
        page.wait_for_timeout(200)
        check('Lỗi tải bước học: thẻ lỗi có biểu tượng + nút "Thử lại" bấm được', fr.evaluate("!!document.querySelector('#teacherLesson .tr-err .tr-err-ico') && document.getElementById('trLsRetry').getBoundingClientRect().height >= 44"))
        shot(page, fr, 'teacher_lesson_error.png')
        check('Không có lỗi JS/CSP', not errs, '; '.join(errs)[:300])
        b.close()

    ok = sum(1 for _, x in results if x)
    print(f'\n{ok}/{len(results)} đạt')
    sys.exit(0 if ok == len(results) else 1)


if __name__ == '__main__':
    main()
