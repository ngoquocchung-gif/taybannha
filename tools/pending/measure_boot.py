#!/usr/bin/env python3
import functools
import http.server
import json
import re
import statistics
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parent.parent
WWW = APP / 'www'
OUT = APP / 'test-shots' / 'measure.json'
PORT = 8771


def serve():
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def end_headers(self):
            self.send_header('Cache-Control', 'no-store')
            super().end_headers()
    H.extensions_map.update({'.wasm': 'application/wasm', '.js': 'text/javascript', '.mjs': 'text/javascript'})
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(H, directory=str(WWW)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def one_load(page):
    steps = {}
    rx = re.compile(r'^\[boot\] (step (\d)|ready): (\d+) ms')

    def on_console(m):
        mm = rx.match(m.text)
        if mm:
            steps['ready' if mm.group(1) == 'ready' else 'step' + mm.group(2)] = int(mm.group(3))
    page.on('console', on_console)
    page.goto(f'http://127.0.0.1:{PORT}/index.html')
    page.wait_for_selector('#boot', state='hidden', timeout=180000)
    page.wait_for_timeout(300)
    page.remove_listener('console', on_console)
    return steps


def main():
    runs = int(sys.argv[sys.argv.index('--runs') + 1]) if '--runs' in sys.argv else 3
    label = sys.argv[sys.argv.index('--label') + 1] if '--label' in sys.argv else 'run'
    srv = serve()
    first, again = [], []
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        for _ in range(runs):
            ctx = b.new_context(viewport={'width': 400, 'height': 860})
            page = ctx.new_page()
            first.append(one_load(page))
            page.close()
            page = ctx.new_page()
            again.append(one_load(page))
            ctx.close()
        b.close()
    srv.shutdown()

    def avg(rows, key):
        vals = [r[key] for r in rows if key in r]
        return round(statistics.mean(vals)) if vals else None
    keys = ['step2', 'step3', 'step4', 'step5', 'ready']
    res = {'label': label, 'runs': runs,
           'first_open_ms': {k: avg(first, k) for k in keys}, 'reopen_ms': {k: avg(again, k) for k in keys},
           'raw': {'first': first, 'reopen': again}}
    data = {}
    if OUT.exists():
        try:
            data = json.loads(OUT.read_text(encoding='utf-8'))
        except Exception:
            data = {}
    boot = [x for x in data.get('boot', []) if x.get('label') != label] + [res]
    data['boot'] = boot
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'[boot] {label}: lần đầu ready TB {res["first_open_ms"]["ready"]} ms | mở lại ready TB {res["reopen_ms"]["ready"]} ms '
          f'(bước: lần đầu {res["first_open_ms"]}, mở lại {res["reopen_ms"]})')


if __name__ == '__main__':
    main()
