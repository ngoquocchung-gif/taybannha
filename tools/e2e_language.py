#!/usr/bin/env python3
import json
import re
import sys
import tempfile

from playwright.sync_api import Error, sync_playwright

import e2e_vozneli as base
from e2e_vozneli import APP, OVERFLOW, RAW, Run, serve

REG = json.loads((APP / 'bot/i18n/registry.json').read_text(encoding='utf-8'))
CAT = {c: json.loads((APP / 'bot/i18n' / c / 'app.json').read_text(encoding='utf-8')) for c in REG['uiReleased']}
DIR = {x['code']: x['dir'] for x in REG['locales']}
DEVICES = {'es': 'es-MX', 'fr': 'fr-FR', 'pt-BR': 'pt-BR', 'de': 'de-DE', 'it': 'it-IT', 'ja': 'ja-JP', 'ko': 'ko-KR', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW', 'id': 'id-ID', 'th': 'th-TH', 'tr': 'tr-TR', 'ru': 'ru-RU', 'ar': 'ar-EG', 'hi': 'hi-IN'}
PAGES = [('/webapp/leccion', 'leccion.html'), ('/webapp/leccion?id=es-a1-cafe-001', 'leccion.html'), ('/webapp/grammar', 'grammar.html'), ('/webapp/grammar#/topic/es-a1-ser-intro', 'grammar.html'), ('/webapp/grammar#/verbs', 'grammar.html'),
         ('/webapp/practica?mode=quick', 'practica.html'), ('/webapp/practica?mode=review', 'practica.html'), ('/webapp/sonidos', 'sonidos.html'), ('/webapp/palabras', 'palabras.html'), ('/webapp/crear', 'crear.html'), ('/webapp/profesor', 'profesor.html'),
         ('/webapp/interprete', 'interprete.html'), ('/webapp/trabajo', 'trabajo.html'), ('/webapp/speaking', 'speaking.html'), ('/webapp/listening', 'listening.html'), ('/webapp/writing', 'writing.html'), ('/webapp/quiz', 'quiz.html'), ('/webapp/camino', 'camino.html')]
VIET = re.compile('[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]')
NATIVE = re.compile('Tiếng Việt|Română')


def leaks(text, code):
    here = set(CAT[code].values())
    other = {v for c in ('en', 'vi') for v in CAT[c].values() if isinstance(v, str) and len(v) > 3 and v not in here}
    lines = [x.strip() for x in text.split('\n') if x.strip() and not NATIVE.search(x)]
    return [x for x in lines if x in other or VIET.search(x)][:6]


def page_of(run, link, path):
    run.page.evaluate("(u) => { const b = document.createElement('button'); b.dataset.webapp = u; document.getElementById('views').appendChild(b); b.click(); b.remove(); }", link)
    for _ in range(100):
        found = next((f for f in run.page.frames if path in f.url), None)
        try:
            if found and found.evaluate("document.readyState === 'complete' && document.body.innerText.trim().length > 20"):
                return found
        except Error:
            pass
        run.page.wait_for_timeout(100)
    raise TimeoutError(link)


def tour(run, code):
    p, bad, wide, raw = run.page, [], [], []
    for view in ('home', 'learn', 'tutor', 'progress', 'settings'):
        p.evaluate("(v) => document.querySelector(`#tabbar [data-view=${v}]`).click()", view)
        p.wait_for_timeout(600)
        bad += [(view, x) for x in leaks(p.inner_text('body'), code)]
        wide += [(view, x) for x in p.evaluate(OVERFLOW)]
        raw += p.evaluate(RAW)
        run.shot(f'lang-{code}-{view}')
    for link, path in PAGES:
        if not (base.WWW / 'webapp' / path).exists():
            continue
        f = page_of(run, link, path)
        f.wait_for_timeout(700)
        name = link.split('/')[-1].split('?')[0].split('#')[0]
        bad += [(link, x) for x in leaks(f.evaluate('document.body.innerText'), code)]
        wide += [(link, x) for x in f.evaluate(OVERFLOW)]
        raw += f.evaluate(RAW)
        run.shot(f'lang-{code}-{name}')
        run.close_app()
    run.check(f'{code}: năm tab và mọi trang chỉ dùng một ngôn ngữ', not bad, bad[:8])
    run.check(f'{code}: màn 360 px không tràn ngang', not wide, wide[:5])
    run.check(f'{code}: không lộ khóa dịch', not raw, raw[:5])


def main():
    srv = serve()
    results = []
    with sync_playwright() as pw:
        for code in [c for c in sys.argv[1:] or REG['uiReleased'] if c in DEVICES]:
            locale = DEVICES[code]
            with tempfile.TemporaryDirectory() as tmp:
                ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 360, 'height': 760}, locale=locale, service_workers='block')
                run = Run(ctx)
                run.open()
                run.ready()
                run.check(f'{code}: máy dùng {locale} thì app tự nhận', run.page.evaluate('AppI18n.ui() + " " + AppI18n.support()') == f'{code} {code}')
                bad = leaks(run.page.inner_text('#sheetCard'), code)
                run.check(f'{code}: màn đầu đúng ngôn ngữ', not bad and run.page.evaluate("document.documentElement.lang + document.documentElement.dir") == code + DIR[code], bad)
                run.page.click('#oSkip')
                run.page.wait_for_timeout(1200)
                tour(run, code)
                if code == 'fr':
                    run.page.evaluate("AppI18n.setSupport('vi')")
                    run.page.wait_for_timeout(300)
                    f = run.go('/webapp/grammar#/topic/es-a1-ser-intro', 'grammar.html')
                    f.wait_for_timeout(400)
                    text = f.evaluate('document.body.innerText')
                    run.check('Giao diện tiếng Pháp, lời giải thích tiếng Việt cùng lúc', 'Exemples' in text and bool(VIET.search(text)), text[:200])
                    run.close_app()
                run.check(f'{code}: không có lỗi JavaScript', not run.errors, run.errors[:3])
                results += run.results
                ctx.close()
    srv.shutdown()
    print(f'E2E ngôn ngữ: {sum(results)}/{len(results)} đạt')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
