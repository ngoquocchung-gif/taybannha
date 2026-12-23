#!/usr/bin/env python3
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
import e2e_teacher_lesson as lesson
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8797

SPEAK = {'transcript': 'I go to school yesterday.', 'pronunciation_feedback': 'Âm cuối rõ.', 'grammar_feedback': 'Dùng quá khứ.', 'vocabulary_feedback': 'Tốt.',
         'corrected_version': 'I went to school yesterday.', 'natural_version': 'I was at school yesterday.', 'score_0_10': 7}
TASK = {'title': 'My day', 'prompt_en': 'Talk about your day.', 'prompt_vi': 'Hãy kể về ngày của bạn.', 'followups': 'Why?', 'grammar_focus': 'Past simple'}
STATE = {'mode': 'ok', 'answers': 0}
_base = e2e.fake_gemini


def fake(prompt):
    if 'speaking coach' in prompt:
        return e2e.text_reply(SPEAK)
    if 'speaking challenge' in prompt:
        return e2e.text_reply(TASK)
    if 'Request type: answer' in prompt:
        STATE['answers'] += 1
    return _base(prompt)


def route(r):
    if STATE['mode'] == 'offline':
        r.abort()
        return
    e2e.route_google(r)


e2e.fake_gemini = fake
RAW = re.compile(r'\[object|undefined|is not a function|Failed to fetch|Unexpected token|TypeError|SyntaxError|HTTP|TTS', re.I)
VOICE_STATES = ['queued', 'running', 'failed', 'error', 'timeout', 'done']


def frame(page, path):
    for _ in range(150):
        f = next((x for x in page.frames if x != page.main_frame and path in x.url), None)
        if f:
            try:
                if f.evaluate("document.readyState === 'complete' && !!window.AppI18n"):
                    return f
            except Exception:
                pass
        page.wait_for_timeout(200)
    raise TimeoutError(path)


def main():
    e2e.serve()
    results = []

    def check(name, ok, detail=''):
        results.append(bool(ok))
        print(('✅' if ok else '❌'), name, detail)

    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, locale='fr-FR', permissions=['microphone'])
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), route)
        page = ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=15000)
        page.fill('#oName', 'Lan')
        page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef')
        page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000)

        page.evaluate("AppHost.openWebApp('/webapp/vip?teacher=1', 'x')")
        fr = frame(page, '/webapp/vip')
        page.wait_for_timeout(800)
        fr.click('#teacherStart')
        if fr.query_selector('#trIntroGo'):
            fr.wait_for_selector('#trIntroGo', timeout=5000)
            fr.click('#trIntroGo')
        lesson.wait_js(fr, "!!(teacherState.lesson && teacherState.lesson.task)")
        fr.fill('#teacherAnswer', 'I is Lan.')
        fr.click('#teacherSubmit')
        lesson.wait_js(fr, "document.querySelectorAll('#teacherChoices button').length === 2 && !document.getElementById('teacherSubmit').disabled")
        n = STATE['answers']
        fr.click('#teacherChoices button >> nth=1')
        lesson.wait_js(fr, "!document.getElementById('teacherSubmit').disabled")
        page.wait_for_timeout(500)
        check('Bài chọn đáp án: bấm B là gửi câu trả lời cho giáo viên chấm', STATE['answers'] == n + 1 and "I'm Chung." in fr.evaluate("teacherState.history.slice(-1)[0].learner"), str((n, STATE['answers'])))
        fr.click('[data-tr-home]')

        fr.click('#teacherNav [data-tab="speaking"]')
        fr.click('#speakNew')
        lesson.wait_js(fr, "document.getElementById('speakPrompt').textContent.includes('My day')")
        t = fr.inner_text('#speakPrompt')
        check('Nói: đề bài đủ dòng, không cờ Việt Nam khi dùng tiếng Pháp, không chữ lỗi', '🇻🇳' not in t and 'Why?' in t and not RAW.search(t), json.dumps(t, ensure_ascii=False))
        fr.click('#record')
        page.wait_for_timeout(1500)
        fr.click('#stopRecord')
        lesson.wait_js(fr, "document.getElementById('speakResult').textContent.includes('7/10') || document.getElementById('speakResult').textContent.includes('⚠️')")
        t = fr.inner_text('#speakResult')
        check('Nói: kết quả chấm hiện đủ câu đã nói, câu sửa, nhận xét', 'I went to school' in t and 'I go to school' in t and 'quá khứ' in t and not RAW.search(t), json.dumps(t, ensure_ascii=False)[:200])

        STATE['mode'] = 'offline'
        for tab, box, btn, out in (('pronunciation', '#pronText', '#pronAnalyze', '#pronResult'), ('chat', '#chatInput', '#chatSend', '#chatBox'),
                                   ('roleplay', '#roleInput', '#roleSend', '#roleResult'), ('tutor', '#tutorInput', '#tutorAsk', '#tutorResult'), ('personal', '', '#personalPlan', '#personalResult')):
            fr.click(f'#teacherNav [data-tab="{tab}"]')
            if box:
                fr.fill(box, 'Hello there')
            fr.click(btn)
            lesson.wait_js(fr, f"document.querySelector('{out}').textContent.includes('⚠️') || document.querySelector('{out}').textContent.includes('🌐')")
            t = fr.inner_text(out)
            check(f'Mất mạng ở tab {tab}: báo dễ hiểu, không lộ lỗi kỹ thuật, nút dùng lại được', not RAW.search(t) and not fr.is_disabled(btn), json.dumps(t, ensure_ascii=False)[:140])
        STATE['mode'] = 'ok'
        page.evaluate('AppHost.closeWebApp()')

        page.evaluate("AppHost.openWebApp('/webapp/voice', 'x')")
        fr = frame(page, '/webapp/voice')
        page.wait_for_timeout(500)
        for st in VOICE_STATES:
            out = fr.evaluate("(s) => { try { return analysisText({ status: s, result: {} }) } catch (e) { return 'ERR ' + e.message } }", st)
            check(f'Hội thoại Live: dòng phân tích sau cuộc gọi ({st}) hiện đúng', bool(out) and not out.startswith('ERR') and 'vl.' not in out, out)
        check('Không có lỗi JavaScript', not errs, str(errs[:3]))
        b.close()
    print(f'\n{sum(results)}/{len(results)} kiểm tra đạt')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
