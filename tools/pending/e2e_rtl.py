#!/usr/bin/env python3
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8786
I18N = Path(__file__).resolve().parent.parent / 'bot' / 'i18n'
VIETNAMESE = re.compile(r'[ăđơưĂĐƠƯạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]')


def main():
    e2e.serve()
    results = []

    def check(name, ok, detail=''):
        results.append(bool(ok))
        print(('✅' if ok else '❌'), name, detail)

    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 400, 'height': 860})
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
        page = ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=15000)
        page.fill('#oName', 'Chung'); page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef'); page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        page.wait_for_function('typeof window.__appHardwareBack === "function"', timeout=60000)
        for lang in ('ar', 'he', 'fr', 'de', 'ru'):
            page.evaluate('c => window.AppI18n.setLang(c)', lang)
            page.wait_for_timeout(1500)
            for skill, key in (('menu:quiz', 'qz.title'), ('menu:listening', 'ls.title'), ('menu:speaking', 'sp.title'), ('menu:writing', 'wr.title')):
                page.click('#tabbar [data-view="learn"]'); page.wait_for_timeout(300)
                page.click(f'#vLearn [data-tile="{skill}"]')
                page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
                page.wait_for_timeout(2500)
                fr = page.query_selector('#waFrame').content_frame()
                fr.wait_for_selector('.px-hero', timeout=30000)
                rtl = lang in ('ar', 'he')
                state = fr.evaluate("({dir: document.documentElement.dir, lang: document.documentElement.lang, over: document.documentElement.scrollWidth - window.innerWidth, text: document.body.innerText, title: document.getElementById('exTitle').textContent})")
                want = json.loads((I18N / ('en' if lang == 'he' else lang) / 'app.json').read_text(encoding='utf-8'))[key]
                check(f'{lang} {skill}: chiều và ngôn ngữ', state['dir'] == ('rtl' if rtl else 'ltr') and state['lang'] == lang, f"{state['dir']} {state['lang']}")
                check(f'{lang} {skill}: tiêu đề theo ngôn ngữ', state['title'] == want, state['title'])
                check(f'{lang} {skill}: không tràn ngang', state['over'] <= 1, str(state['over']))
                check(f'{lang} {skill}: không còn tiếng Việt', not VIETNAMESE.search(state['text']), ' | '.join(l for l in state['text'].split('\n') if VIETNAMESE.search(l))[:300])
                page.screenshot(path=str(e2e.SHOTS / f'rtl_{lang}_{skill[5:]}.png'))
                page.evaluate('window.__appHardwareBack()'); page.wait_for_timeout(600)
            page.evaluate("AppHost.openWebApp('/webapp/api-key.html', 'Key')")
            page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
            page.wait_for_timeout(1800)
            fr = page.query_selector('#waFrame').content_frame()
            fr.wait_for_selector('#keyList .key', timeout=30000)
            fr.evaluate("document.querySelector('details').open = true")
            state = fr.evaluate("({dir: document.documentElement.dir, over: document.documentElement.scrollWidth - window.innerWidth, text: document.body.innerText})")
            cat = json.loads((I18N / ('en' if lang == 'he' else lang) / 'app.json').read_text(encoding='utf-8'))
            check(f'{lang} api-key: chiều chữ, không tràn ngang', state['dir'] == ('rtl' if lang in ('ar', 'he') else 'ltr') and state['over'] <= 1, f"{state['dir']} {state['over']}")
            check(f'{lang} api-key: nút theo ngôn ngữ, không còn tiếng Việt', cat['app.key_sheet.dan_key_vua_sao_chep'] in state['text'] and not VIETNAMESE.search(state['text']), ' | '.join(l for l in state['text'].split('\n') if VIETNAMESE.search(l))[:300])
            page.screenshot(path=str(e2e.SHOTS / f'rtl_{lang}_apikey.png'))
            page.evaluate('window.__appHardwareBack()'); page.wait_for_timeout(600)
            page.evaluate("AppHost.openWebApp('/webapp/hoc-homnay?tab=create', 'AI')")
            page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
            page.wait_for_timeout(2500)
            fr = page.query_selector('#waFrame').content_frame()
            fr.wait_for_selector('.tab[data-view="create"].active', timeout=30000)
            state = fr.evaluate("({dir: document.documentElement.dir, over: document.documentElement.scrollWidth - window.innerWidth, text: document.body.innerText})")
            check(f'{lang} bài học AI: chiều chữ, không tràn ngang', state['dir'] == ('rtl' if lang in ('ar', 'he') else 'ltr') and state['over'] <= 1, f"{state['dir']} {state['over']}")
            check(f'{lang} bài học AI: nút theo ngôn ngữ, không còn tiếng Việt', cat['hh.create_btn'] in state['text'] and not VIETNAMESE.search(state['text']), ' | '.join(l for l in state['text'].split('\n') if VIETNAMESE.search(l))[:300])
            page.screenshot(path=str(e2e.SHOTS / f'rtl_{lang}_lessons.png'))
            fr.evaluate("""c => { showReader(''); View.render(document.getElementById('lessonContent'), {title: 'At the cafe', level: 'A2', support_lang: c, estimated_time: 10,
                situations: [{title: 'Counter', dialogue: [{speaker: 'A', text: 'Hello.'}]}], vocabulary: [{word: 'latte'}], practice: [{question: 'Pick one', answer: 'a', type: 'grammar'}],
                quiz: {questions: [{question: 'Hi?', options: ['a', 'b'], answer: 'a'}]}, review: {spaced_review_days: [1, 3]}}, {key: 'rtl-' + c});
                View.setLessonAudio(null, null, {retry: true}); View.setImage(null, '', {retry: true}); }""", lang)
            page.wait_for_timeout(600)
            state = fr.evaluate("({over: document.documentElement.scrollWidth - window.innerWidth, text: document.getElementById('lessonContent').innerText})")
            check(f'{lang} đọc bài: không tràn ngang', state['over'] <= 1, str(state['over']))
            check(f'{lang} đọc bài: nhãn theo ngôn ngữ, không còn tiếng Việt', cat['lv.sec_vocab'].lower() in state['text'].lower() and not VIETNAMESE.search(state['text']), ' | '.join(l for l in state['text'].split('\n') if VIETNAMESE.search(l))[:300])
            page.screenshot(path=str(e2e.SHOTS / f'rtl_{lang}_reader.png'))
            fr.evaluate("document.getElementById('readerBack').click()")
            page.evaluate('window.__appHardwareBack()'); page.wait_for_timeout(600)
        page.evaluate("window.AppI18n.setLang('fr')")
        page.wait_for_timeout(1500)
        page.click('#tabbar [data-view="learn"]'); page.wait_for_timeout(300)
        page.click('#vLearn [data-tile="menu:speaking"]'); page.wait_for_timeout(2500)
        fr = page.query_selector('#waFrame').content_frame()
        fr.click('[data-mode="picture"]'); fr.wait_for_selector('#mic', timeout=60000)
        body = fr.inner_text('body')
        check('fr Mô tả hình ảnh: nhãn tiếng Pháp, cảnh và từ gợi ý không còn tiếng Việt', 'Décrire une image' in body and not VIETNAMESE.search(body), ' | '.join(l for l in body.split('\n') if VIETNAMESE.search(l))[:300])
        page.screenshot(path=str(e2e.SHOTS / 'rtl_fr_picture.png'))
        page.evaluate('window.__appHardwareBack()'); fr.wait_for_selector('.px-lr', timeout=30000)
        body = fr.inner_text('body')
        check('fr Kho đề nói: không còn tiếng Việt', not VIETNAMESE.search(body), ' | '.join(l for l in body.split('\n') if VIETNAMESE.search(l))[:300])
        page.evaluate('window.__appHardwareBack()'); page.wait_for_timeout(600)
        page.click('#tabbar [data-view="learn"]'); page.wait_for_timeout(300)
        page.click('#vLearn [data-tile="menu:quiz"]'); page.wait_for_timeout(2500)
        fr = page.query_selector('#waFrame').content_frame()
        fr.click('[data-t="vocab"]'); fr.wait_for_selector('.px-opt', timeout=60000)
        head = fr.inner_text('.ex-app')
        check('fr đang làm bài: tiêu đề chủ đề theo ngôn ngữ', not VIETNAMESE.search(head), head.replace('\n', ' | '))
        fr.click('.px-opt'); page.wait_for_timeout(500)
        page.evaluate('window.__appHardwareBack()'); fr.wait_for_selector('.px-lr', timeout=30000)
        cards = fr.inner_text('.px-resume') + ' | ' + fr.locator('.px-lr .ht b').first.inner_text() + ' | ' + fr.locator('.px-lr .ht small').first.inner_text()
        check('fr Kho bài kiểm tra: tên chủ đề và số câu theo ngôn ngữ', 'Vocabulaire' in cards and 'questions' in cards, cards.replace('\n', ' | '))
        page.evaluate('window.__appHardwareBack()'); page.wait_for_timeout(600)
        page.evaluate("window.AppI18n.setLang('ja')")
        page.wait_for_timeout(1500)
        page.click('#tabbar [data-view="learn"]'); page.wait_for_timeout(300)
        page.click('#vLearn [data-tile="menu:speaking"]'); page.wait_for_timeout(2500)
        fr = page.query_selector('#waFrame').content_frame()
        fr.click('[data-mode="picture"]'); fr.wait_for_selector('#mic', timeout=60000)
        body = fr.inner_text('body')
        ja = json.loads((I18N / 'ja' / 'bot.json').read_text(encoding='utf-8'))
        scenes = [v for k, v in ja.items() if re.fullmatch(r'bot\.picture\.s\d\d', k)]
        words = [v for k, v in ja.items() if re.fullmatch(r'bot\.picture\.s\d\d\.w\d', k)]
        check('ja Mô tả hình ảnh: cảnh và nghĩa từ gợi ý bằng tiếng Nhật, không còn tiếng Việt', any(s in body for s in scenes) and sum(w in body for w in words) >= 3 and not VIETNAMESE.search(body), body.replace('\n', ' | ')[:200])
        page.screenshot(path=str(e2e.SHOTS / 'rtl_ja_picture.png'))
        page.evaluate('window.__appHardwareBack()'); page.wait_for_timeout(600)
        page.evaluate('window.__appHardwareBack()'); page.wait_for_timeout(600)
        check('Không có lỗi JavaScript', not errs, ' | '.join(errs)[:300])
        b.close()
    print(f'{sum(results)}/{len(results)} đạt')
    return 0 if all(results) else 1


if __name__ == '__main__':
    sys.exit(main())
