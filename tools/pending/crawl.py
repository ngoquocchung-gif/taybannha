#!/usr/bin/env python3
import json
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

LIMIT = int(sys.argv[1]) if len(sys.argv) > 1 else 400
e2e.PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8768
OUT = e2e.SHOTS / 'crawl_report.json'
SKIP = re.compile(r'(clear|reset|delete|xoa|:del\b|restore|import|logout|vip:buy|vip:pay|pay:|order|:stop\b|backup)', re.I)
TILES = ['menu:lesson', 'menu:vocab', 'menu:grammar', 'menu:listening', 'menu:speaking', 'menu:writing', 'menu:quiz',
         'menu:progress', 'menu:settings', 'menu:chat', 'menu:vip', 'menu:roleplay', 'menu:home']
CMDS = ['/start', '/help', '/learn', '/ngay', '/vocab', '/grammar', '/listening', '/speak', '/writing', '/quiz', '/progress',
        '/profile', '/chat', '/hoithoai', '/roleplay', '/ontap', '/tuan', '/tumoi', '/lichtu', '/tu6000', '/taobai',
        '/phiendich', '/vip', '/clean', '/stop', '/lichtu 20:45', '/lichtu tat']
BAD_TEXT = re.compile(r'((?i:traceback|exception|lỗi hệ thống|đã xảy ra lỗi|không thể xử lý|error:|not found|undefined|\[object)|\bNone\b)')


def norm(cb):
    cb = re.sub(r'[0-9a-f]{8,}', 'H', cb)
    return re.sub(r'\d+', 'N', cb)


def main():
    e2e.serve()
    report = {'presses': [], 'errors': [], 'console': [], 'webapps': set(), 'urls': set()}
    t0 = time.time()
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, permissions=['microphone'])
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
        page = ctx.new_page()
        cur = {'step': 'boot'}
        page.on('pageerror', lambda e: report['errors'].append({'step': cur['step'], 'kind': 'pageerror', 'text': str(e)[:500]}))

        def on_console(m):
            t = m.text
            if m.type == 'error' or re.search(r'Traceback|Error|Exception|WARNING|ERROR', t):
                if 'favicon' in t or 'net::ERR' in t:
                    return
                report['console'].append({'step': cur['step'], 'type': m.type, 'text': t[:1500]})
        page.on('console', on_console)
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=10000)
        page.fill('#oName', 'Chung'); page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef'); page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000); page.wait_for_timeout(1500)

        def idle():
            page.wait_for_timeout(250)
            try:
                e2e.wait_js(page, '!window.__chat.awaiting', timeout=90000)
            except Exception:
                report['errors'].append({'step': cur['step'], 'kind': 'timeout', 'text': 'không xong sau 90s'})
            page.wait_for_timeout(500)

        def snapshot():
            return page.evaluate("""() => { const C = window.__chat; return C.msgs.filter(m => m.from !== 'me').map(m => ({ id: m.id, kind: m.kind,
              text: (m.text || m.caption || '').slice(0, 1200), kb: ((m.reply_markup || {}).inline_keyboard || []).flat().map(b => ({ text: b.text,
              cb: b.callback_data || null, wa: b.web_app ? (b.web_app.url || b.web_app) : null, url: b.url || null })) })); }""")

        def check_screen():
            return page.evaluate("""() => { const f = document.querySelector('#screen .pscreen.focus'); const t = f ? f.innerText : '';
              return { err: (document.querySelector('#screen .perr') || {}).innerText || '', has: !!f, raw: /\\*\\*\\S|__\\w[^_]*__|&lt;|&gt;|&amp;|<\\/?b>|\\\\[_*]/.test(t), empty: !!f && t.trim().length < 3, title: document.getElementById('viewTitle').textContent,
                       status: document.getElementById('status').textContent, toast: document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent }; }""")

        seen_msgs = {}
        queue = []
        seen_keys = set()

        def harvest():
            for m in snapshot():
                old = seen_msgs.get(m['id'])
                seen_msgs[m['id']] = m
                if old and old['text'] == m['text'] and len(old['kb']) == len(m['kb']):
                    continue
                for btn in m['kb']:
                    if btn['wa']:
                        report['webapps'].add(btn['wa']); continue
                    if btn['url']:
                        report['urls'].add(btn['url']); continue
                    cb = btn['cb']
                    if not cb:
                        continue
                    k = norm(cb)
                    if k in seen_keys or SKIP.search(cb):
                        continue
                    seen_keys.add(k)
                    queue.append((m['id'], btn['text'], cb))

        def record(label, before_ids):
            after = snapshot()
            new = [m for m in after if m['id'] not in before_ids or m['text'] != seen_msgs.get(m['id'], {}).get('text')]
            r = page.evaluate('window.__lastRun || null')
            cbt = page.evaluate('(window.__cbTexts || []).splice(0)')
            scr = check_screen()
            entry = {'step': label, 'ok': (r or {}).get('ok'), 'handled': (r or {}).get('handled'), 'error': (r or {}).get('error'),
                     'new': [re.sub(r'\s+', ' ', m['text'])[:160] for m in new][:4], 'cb_text': cbt, 'screen': scr}
            report['presses'].append(entry)
            if r and r.get('ok') is False:
                report['errors'].append({'step': label, 'kind': 'python', 'text': (r.get('error') or '') + '\n' + (r.get('trace') or '')[-1200:]})
            if r and r.get('handled') is False:
                report['errors'].append({'step': label, 'kind': 'unhandled', 'text': 'không có handler'})
            for m in new:
                if BAD_TEXT.search(m['text']):
                    report['errors'].append({'step': label, 'kind': 'bad_text', 'text': m['text'][:400]})
            for t in cbt:
                if BAD_TEXT.search(t or ''):
                    report['errors'].append({'step': label, 'kind': 'bad_alert', 'text': t[:300]})
            if scr.get('err'):
                report['errors'].append({'step': label, 'kind': 'error_card', 'text': scr['err'][:300]})
            if scr['raw'] or scr['empty']:
                report['errors'].append({'step': label, 'kind': 'render', 'text': json.dumps(scr, ensure_ascii=False)})
            if not new and not cbt:
                report['errors'].append({'step': label, 'kind': 'no_response', 'text': 'bấm xong không có gì thay đổi'})

        def act(label, js):
            cur['step'] = label
            before = {m['id'] for m in snapshot()}
            page.evaluate('window.__lastRun = null')
            page.evaluate(js)
            idle()
            record(label, before)
            harvest()

        for t in TILES:
            act('tile ' + t, f"window.__chat.tile({json.dumps(t)})")
        for c in CMDS:
            act('cmd ' + c, f"window.__chat.command({json.dumps(c)})")
        n = 0
        answered = {}
        while queue and n < LIMIT and time.time() - t0 < 1500:
            mid, text, cb = queue.pop(0)
            n += 1
            if not page.evaluate(f'window.__chat.byId.has({json.dumps(mid)})'):
                continue
            js = f"""(() => {{ const C = window.__chat; const m = C.byId.get({json.dumps(mid)}); if (!m) return;
              const el = document.createElement('button'); return C.press(m, {{ text: {json.dumps(text)}, callback_data: {json.dumps(cb)} }}, el); }})()"""
            act(f'press [{text}] {cb}', js)
            fam = norm(cb).split(':')[0]
            if answered.get(fam, 0) < 2 and page.evaluate("!document.getElementById('composer').hidden"):
                answered[fam] = answered.get(fam, 0) + 1
                act(f'answer after {cb}', "window.__chat.sendText('I usually go to work by bus because it is cheap.')")
            if n % 20 == 0:
                print(f'… {n} lần bấm, còn {len(queue)} trong hàng đợi, {len(report["errors"])} vấn đề', flush=True)
        b.close()
    report['webapps'] = sorted(report['webapps']); report['urls'] = sorted(report['urls'])
    report['summary'] = {'presses': len(report['presses']), 'errors': len(report['errors']), 'console': len(report['console']), 'left_in_queue': len(queue), 'seconds': round(time.time() - t0)}
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps(report['summary'], ensure_ascii=False))


if __name__ == '__main__':
    main()
