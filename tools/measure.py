#!/usr/bin/env python3
import json
import platform
import re
import statistics
import subprocess
import sys
import tempfile
import time
import zipfile

from playwright.sync_api import sync_playwright

import e2e_vozneli as base
from e2e_vozneli import APP, WWW, Run, serve

OUT = APP / 'test-shots' / 'measure.json'
SLOW_CPU = 4
SEARCH = """
const fs = require('fs'), vm = require('vm'), dir = process.argv[1], root = {}; root.window = root; vm.createContext(root);
for (const f of ['palabras_core.js', 'palabras_data.js']) vm.runInContext(fs.readFileSync(dir + '/' + f, 'utf8'), root);
const items = root.VOCAB.topics.flatMap((t) => JSON.parse(fs.readFileSync(dir + '/palabras_' + t.id + '.json', 'utf8'))), asks = ['caf', 'nhà', 'el agua', 'tren', 'xyz', 'comer'], time = (list) => { const t = process.hrtime.bigint(); for (let i = 0; i < 20; i++) asks.forEach((q) => root.WordCore.search(list, q, 'vi')); return Number(process.hrtime.bigint() - t) / 1e6 / (20 * asks.length); };
const big = Array.from({ length: 6000 }, (_, i) => items[i % items.length]); time(items);
console.log(JSON.stringify({ items: items.length, ms: +time(items).toFixed(2), ms_at_6000: +time(big).toFixed(2) }));
"""


def sizes():
    files = [f for f in WWW.rglob('*') if f.is_file()]
    with zipfile.ZipFile(WWW / 'bot.zip') as z:
        unpacked = sum(i.file_size for i in z.infolist())
    mb = lambda n: round(n / 1e6, 2)
    return {'www_mb': mb(sum(f.stat().st_size for f in files)), 'files': len(files), 'pyodide_mb': mb(sum(f.stat().st_size for f in files if 'pyodide' in f.parts)),
            'bot_zip_mb': mb((WWW / 'bot.zip').stat().st_size), 'bot_unpacked_mb': mb(unpacked)}


def boot(pw, slow):
    first, again = [], []
    for _ in range(3):
        with tempfile.TemporaryDirectory() as tmp:
            ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 390, 'height': 800}, service_workers='block')
            for rows in (first, again):
                page, seen = ctx.new_page(), []
                if slow > 1:
                    ctx.new_cdp_session(page).send('Emulation.setCPUThrottlingRate', {'rate': slow})
                page.on('console', lambda m, seen=seen: seen.append(m.text))
                start = time.time()
                page.goto(base.BASE)
                page.wait_for_selector('#boot', state='hidden', timeout=180000)
                shown = time.time() - start
                while not any(re.search(r'\[boot\] ready', x) for x in seen):
                    page.wait_for_timeout(50)
                rows.append((round(shown * 1000), round((time.time() - start) * 1000)))
                page.evaluate("localStorage.setItem('vz_onboarded', 'true')")
                page.wait_for_timeout(500)
                page.close()
            ctx.close()
    med = lambda rows, i: round(statistics.median(r[i] for r in rows))
    return {'cold_screen_ms': med(first, 0), 'cold_ready_ms': med(first, 1), 'reopen_screen_ms': med(again, 0), 'reopen_ready_ms': med(again, 1)}


def lessons(pw):
    with tempfile.TemporaryDirectory() as tmp:
        ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 390, 'height': 800}, locale='vi-VN', service_workers='block')
        run = Run(ctx)
        run.open()
        run.ready()
        run.page.click('#oSkip')
        run.page.wait_for_timeout(1000)
        run.page.evaluate('AppPro.tryPro(true)')
        cdp = ctx.new_cdp_session(run.page)
        ids = ['es-a1-cafe-001', 'es-a1-presentarse-001', 'es-a1-direcciones-001'] + list(json.loads((APP / 'bot/content/es/career.json').read_text(encoding='utf-8'))['lessons'])[:7]

        def used():
            run.page.wait_for_timeout(300)
            cdp.send('HeapProfiler.collectGarbage')
            cdp.send('Performance.enable')
            got = {m['name']: m['value'] for m in cdp.send('Performance.getMetrics')['metrics']}
            return {'heap_mb': round(got['JSHeapUsedSize'] / 1e6, 1), 'nodes': int(got['Nodes']), 'frames': int(got['Frames'])}
        marks, opened = {'0': used()}, []
        for n in range(20):
            start = time.time()
            f = run.go('/webapp/leccion?id=' + ids[n % len(ids)], 'leccion.html')
            f.wait_for_selector('[data-open=dialogue]')
            opened.append(round((time.time() - start) * 1000))
            f.evaluate("LessonView.open('dialogue')")
            run.close_app()
            if n + 1 in (1, 10, 20):
                marks[str(n + 1)] = used()
        out = {'after_lessons': marks, 'open_ms_median': round(statistics.median(opened)), 'open_ms_max': max(opened), 'external_requests': len(run.external), 'js_errors': len(run.errors)}
        ctx.close()
        return out


def main():
    if not (WWW / 'bot.zip').exists():
        sys.exit('Chưa có www/: chạy python3 tools/build.py bot trước.')
    srv = serve()
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        version = b.version
        b.close()
        out = {'time': time.strftime('%Y-%m-%d %H:%M'), 'machine': f'{platform.system()} {platform.machine()}, Chromium {version}', 'size': sizes(), 'boot': boot(pw, 1), f'boot_cpu_{SLOW_CPU}x_slower': boot(pw, SLOW_CPU), 'twenty_lessons': lessons(pw)}
    srv.shutdown()
    out['word_search'] = json.loads(subprocess.run(['node', '-e', SEARCH, str(WWW / 'webapp')], capture_output=True, text=True, check=True).stdout)
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
