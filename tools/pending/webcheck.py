#!/usr/bin/env python3
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8766
OUT = e2e.SHOTS / 'webcheck_report.json'
PAGES = ['/webapp/vip?teacher=1', '/webapp/vip', '/webapp/voice', '/webapp/translator', '/webapp/taobai', '/webapp/hoc-homnay',
         '/webapp/api-key', '/webapp/tu6000/']
V6 = ['dashboard', 'learn', 'learn?set=new', 'topics', 'topic/T01', 'topic/T17?branch=T17-B', 'word/V01001', 'mindmap', 'more', 'analytics', 'session', 'review',
      'flashcards', 'quiz', 'listening', 'speaking', 'communication', 'recall?src=mixed', 'reverse', 'semantic', 'palace', 'mymap', 'contrast',
      'examples', 'pronlab', 'plisten', 'chat', 'errors', 'weekly', 'insights', 'placement', 'challenge', 'favorites', 'settings']
BAD = re.compile(r'(Telegram|initData|Có lỗi khi tải màn hình|[Kk]hông tải được|Traceback|undefined|\[object Object\]|\bNaN\b|Error:)')


def main():
    e2e.serve()
    rep = {'pages': [], 'v6': [], 'errors': []}
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, permissions=['microphone'])
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
        page = ctx.new_page()
        cur = {'step': 'boot'}
        page.on('pageerror', lambda e: rep['errors'].append({'step': cur['step'], 'kind': 'pageerror', 'text': str(e)[:600]}))
        page.on('console', lambda m: (m.type == 'error' or 'Traceback' in m.text) and 'favicon' not in m.text and rep['errors'].append({'step': cur['step'], 'kind': 'console', 'text': m.text[:800]}))
        page.on('response', lambda r: r.status >= 400 and '127.0.0.1' in r.url and 'favicon' not in r.url and rep['errors'].append({'step': cur['step'], 'kind': f'http {r.status}', 'text': r.url}))
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=10000)
        page.fill('#oName', 'Chung'); page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef'); page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000); page.wait_for_timeout(1500)
        page.evaluate('AppPro.devGrant(1)')
        for url in PAGES:
            cur['step'] = 'webapp ' + url
            page.evaluate("""(u) => { const b = document.createElement('button'); b.dataset.webapp = u; b.innerHTML = '<b>x</b>'; document.getElementById('vHome').appendChild(b); b.click(); b.remove(); }""", url)
            page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
            page.wait_for_timeout(7000)
            fr = next((f for f in page.frames if f != page.main_frame and f.url != 'about:blank'), None)
            txt = fr.inner_text('body')[:3000] if fr else ''
            name = re.sub(r'\W+', '_', url.strip('/'))
            page.screenshot(path=str(e2e.SHOTS / f'wc_{name}.png'))
            rep['pages'].append({'url': url, 'frame': fr.url if fr else None, 'title': page.inner_text('#waTitle'), 'text': re.sub(r'\s+', ' ', txt)[:300]})
            if not txt.strip():
                rep['errors'].append({'step': cur['step'], 'kind': 'empty', 'text': 'trang trắng'})
            for m in BAD.finditer(txt):
                rep['errors'].append({'step': cur['step'], 'kind': 'bad_text', 'text': txt[max(0, m.start() - 80):m.end() + 80]})
            if url == '/webapp/tu6000/' and fr:
                for r in V6:
                    cur['step'] = 'v6 #/' + r
                    fr.evaluate('(h) => { location.hash = "#/" + h; }', r)
                    page.wait_for_timeout(1800)
                    t = fr.inner_text('body')[:4000]
                    rep['v6'].append({'route': r, 'title': fr.evaluate("(document.querySelector('.top h1')||{}).textContent || ''"), 'text': re.sub(r'\s+', ' ', t)[:200]})
                    for m in BAD.finditer(t):
                        rep['errors'].append({'step': cur['step'], 'kind': 'bad_text', 'text': t[max(0, m.start() - 80):m.end() + 80]})
                    page.screenshot(path=str(e2e.SHOTS / f"wc_v6_{re.sub(r'\\W+', '_', r)}.png"))
                fr.evaluate('() => { location.hash = "#/dashboard"; }')
            page.click('#waClose'); page.wait_for_timeout(800)
        b.close()
    OUT.write_text(json.dumps(rep, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps({'pages': len(rep['pages']), 'v6': len(rep['v6']), 'errors': len(rep['errors'])}))


if __name__ == '__main__':
    main()
