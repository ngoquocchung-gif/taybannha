#!/usr/bin/env python3
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8767
BAD = re.compile(r'Telegram|initData|Chưa xác thực|xác thực tài khoản|HTTP 401')
CASES = [
    ('/webapp/vip?teacher=1', ['#trOpenTopics', '.tr-tcard[data-id="restaurant"]', '#trDetailStart', '#trCtlEnd', '#trBackHome', '#teacherStart']),
    ('/webapp/voice', ['#start']),
    ('/webapp/translator', ['#start', '#history']),
    ('/webapp/taobai', []),
    ('/webapp/hoc-homnay', []),
]


def main():
    e2e.serve()
    res, errors = [], []
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, permissions=['microphone'])
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
        ctx.route(re.compile(r'https://telegram\.org/.*'), lambda r: (errors.append('tải telegram.org: ' + r.request.url), r.abort()))
        page = ctx.new_page()
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=10000)
        page.fill('#oName', 'Chung'); page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef'); page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000); page.wait_for_timeout(1500)
        for url, clicks in CASES:
            page.evaluate("""(u) => { const b = document.createElement('button'); b.dataset.webapp = u; b.innerHTML = '<b>x</b>'; document.getElementById('vHome').appendChild(b); b.click(); b.remove(); }""", url)
            page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
            page.wait_for_timeout(5000)
            fr = next((f for f in page.frames if f != page.main_frame and f.url != 'about:blank'), None)
            done = []
            for sel in clicks:
                try:
                    el = fr.query_selector(sel)
                    if el and el.is_visible() and el.is_enabled():
                        el.click(); done.append(sel); page.wait_for_timeout(4000)
                except Exception as e:
                    done.append(sel + ' (lỗi bấm: ' + str(e)[:80] + ')')
            txt = fr.inner_text('body') if fr else ''
            page.screenshot(path=str(e2e.SHOTS / ('noauth_' + re.sub(r'\W+', '_', url.strip('/')) + '.png')))
            bad = [txt[max(0, m.start() - 80):m.end() + 80].replace('\n', ' ') for m in BAD.finditer(txt)]
            errors += [f'{url}: {x}' for x in bad]
            res.append({'url': url, 'clicked': done, 'bad': len(bad)})
            page.click('#waClose'); page.wait_for_timeout(800)
        b.close()
    print(json.dumps({'pages': res, 'errors': errors}, ensure_ascii=False, indent=1))
    sys.exit(1 if errors else 0)


if __name__ == '__main__':
    main()
