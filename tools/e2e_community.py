#!/usr/bin/env python3
import json
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

import e2e_vozneli as base
from build import csp_allow
from e2e_vozneli import APP, OVERFLOW, RAW, Run, serve

base.INIT = base.INIT.replace("navigator, 'onLine', { get: () => false }", "navigator, 'onLine', { get: () => localStorage.getItem('__net') !== '0' }")
LIB, PORT = 'https://lib.vozneli.test', 8788
LESSON = json.loads(subprocess.run([sys.executable, '-c', '''
import sys, json, runpy
sys.argv = ["x", "--none"]
src = open("tools/test_community_library.py", encoding="utf-8").read()
code = src[:src.index("if len(sys.argv) > 1")].replace("Path(__file__).resolve().parent.parent", "Path(%r)")
exec(code)
print(json.dumps(lesson("vi", ident="ai-share"), ensure_ascii=False))
''' % str(APP)], cwd=APP, capture_output=True, text=True, check=True).stdout.strip().split('\n')[-1])

SEED = r"""async (lesson) => {
  const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 320, 180); g.fillStyle = '#fc3'; g.fillRect(40, 40, 120, 90);
  await window.LessonFiles.save(lesson, 'job-1');
  await window.LessonFiles.saveImage(lesson.lessonId, await new Promise((r) => c.toBlob(r, 'image/png')));
  const V = window.LessonVoice, script = await V.buildScript(lesson, 'vi', 'es-MX'), n = script.segments.length, ms = n * 500 + 200;
  const pcm = new Int16Array(16 * ms); for (let i = 0; i < pcm.length; i++) pcm[i] = 4000 * Math.sin(i / 8);
  const wav = window.parent.AppWav.writeWav(pcm, 16000);
  await V.store.patch(V.recordId(lesson, script), { audioBlob: new Blob([wav], { type: 'audio/wav' }), durationMs: ms, scriptHash: script.hash, voices: { male: 'Puck', female: 'Kore' }, model: 'tts-1', timeline: { version: V.VERSION, hash: script.hash, segments: script.segments.map((s, i) => ({ id: s.id, startMs: i * 500 + 50, endMs: i * 500 + 450, verified: true })) } });
}"""


class ShareRun(Run):
    def __init__(self, ctx, url=LIB):
        self.url, self.sent, self.cut = url, [], ''
        super().__init__(ctx)

    def route(self, route):
        req = route.request
        if 'app.config.json' in req.url:
            cfg = json.loads((base.WWW / 'app.config.json').read_text(encoding='utf-8'))
            cfg['community'] = {'url': self.url}
            return route.fulfill(json=cfg)
        if self.url and req.url.split('?')[0] in (base.BASE, base.BASE + 'index.html'):
            return route.fulfill(content_type='text/html', body=csp_allow((base.WWW / 'index.html').read_text(encoding='utf-8'), self.url))
        if not req.url.startswith(LIB):
            return super().route(route)
        cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'etag'}
        if req.method == 'OPTIONS':
            return route.fulfill(status=204, headers=cors)
        if self.cut and self.cut in req.url:
            return route.abort('internetdisconnected')
        data = req.post_data_buffer
        self.sent.append((req.method, req.url[len(LIB):], data or b'', req.headers))
        head = {k: v for k, v in req.headers.items() if k in ('x-install-id', 'content-type', 'idempotency-key', 'if-none-match')}
        try:
            r = urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{PORT}' + req.url[len(LIB):], data=data, method=req.method, headers=head))
            code, body, ctype = r.status, r.read(), r.headers.get('content-type')
        except urllib.error.HTTPError as e:
            code, body, ctype = e.code, e.read(), e.headers.get('content-type')
        return route.fulfill(status=code, headers={**cors, 'content-type': ctype or 'application/json'}, body=body)

    def start(self, support):
        self.open()
        self.ready()
        self.page.evaluate("(s) => { AppI18n.setLang(s); AppI18n.setSupport(s); }", support)
        self.page.click('#oSkip')
        self.page.wait_for_timeout(1500)

    def wait(self, f, expr, timeout=25):
        for _ in range(timeout * 10):
            try:
                if f.evaluate(expr):
                    return
            except Exception:
                pass
            self.page.wait_for_timeout(100)
        self.shot('share-timeout')
        raise TimeoutError(expr + ' | ' + f.evaluate('document.body.innerText')[:400] + ' | ' + ' | '.join(self.errors[-3:]))


def author(run):
    p = run.page
    f = run.go('/webapp/leccion', 'leccion.html')
    f.evaluate(SEED, LESSON)
    run.close_app()
    f = run.go('/webapp/leccion?id=ai-share', 'leccion.html')
    run.wait(f, "!!document.querySelector('[data-share=on]')")
    p.wait_for_timeout(800)
    run.shot('c-1-lesson')
    run.check('Mặc định riêng tư: mở bài không gửi gì', not [s for s in run.sent if s[0] != 'GET'])
    f.locator('[data-share]').click()
    p.wait_for_timeout(400)
    run.shot('c-2-ask')
    run.check('Hỏi trước khi chia sẻ, nói rõ gửi gì', 'chìa khóa AI' in p.locator('#dialogs, .dialog, [role=dialog], [role=alertdialog]').last.inner_text())
    run.cut = '/upload/'
    p.get_by_role('button', name='Chia sẻ', exact=True).last.click()
    run.wait(f, "/tự gửi tiếp/.test(document.querySelector('#shareBox').innerText)", 40)
    run.shot('c-3-waiting')
    run.check('Mất mạng lúc gửi ảnh: nói rõ sẽ tự gửi tiếp', not any(s[1].endswith('/assets/contribute') for s in run.sent))
    run.cut = ''
    run.close_app()
    f = run.go('/webapp/leccion?id=ai-share', 'leccion.html')
    run.wait(f, "!localStorage.getItem('vz_cl_wait') || localStorage.getItem('vz_cl_wait') === '{}'", 130)
    run.wait(f, "!!document.querySelector('[data-share=off]')", 40)
    run.shot('c-3-shared')
    paths = [s[1] for s in run.sent if s[0] != 'GET']
    run.check('Gửi đủ bài, ảnh và giọng đọc', '/v1/library/lessons' in paths and any(x.endswith('/assets/contribute') for x in paths) and any(x.endswith('/audio/vi/publish') for x in paths), paths)
    raw = b' '.join(s[2] for s in run.sent if s[1].endswith('/lessons') or 'reserve' in s[1] or 'publish' in s[1])
    run.check('Không gửi mã bài trên máy, khóa hay tên', b'ai-share' not in raw and b'job-1' not in raw and b'AIza' not in raw)
    n = len([s for s in run.sent if s[0] != 'GET'])
    run.close_app()
    f = run.go('/webapp/leccion?id=ai-share', 'leccion.html')
    p.wait_for_timeout(1500)
    run.check('Mở lại bài: không gửi lần nữa', len([s for s in run.sent if s[0] != 'GET']) == n)
    run.close_app()


def reader(run):
    p = run.page
    f = run.go('/webapp/leccion', 'leccion.html')
    f.locator('[data-community]').click()
    f = run.frame('comunidad.html')
    run.wait(f, "!!document.querySelector('[data-id]')")
    run.shot('c-4-list')
    f.locator('[data-id]').first.click()
    p.wait_for_timeout(800)
    run.shot('c-5-detail')
    text = f.locator('#view').inner_text()
    run.check('Người học khác thấy bài, có ảnh và biết bài chưa có tiếng Anh', 'English' in text and f.locator('#cover img').count() == 1, text)
    f.locator('#get').click()
    f = run.frame('leccion.html')
    run.wait(f, "!!document.querySelector('[data-localize]')")
    p.wait_for_timeout(500)
    run.shot('c-6-downloaded')
    run.check('Tải về mở được ngay, có ảnh, có nút thêm giải thích', f.locator('.vz-hero').count() == 1 and not f.locator('[data-share]').count())
    run.check('Chỉ đọc nên không gửi mã cài đặt', all(s[0] == 'GET' and 'x-install-id' not in s[3] for s in run.sent), [s[:2] for s in run.sent if s[0] != 'GET'])
    run.close_app()
    p.evaluate("AppI18n.setSupport('vi')")
    f = run.go('/webapp/comunidad', 'comunidad.html')
    run.wait(f, "!!document.querySelector('[data-id]')")
    run.check('Danh sách đánh dấu bài đã tải', f.locator('[data-id]').first.inner_text().count('✓') == 1)
    f.locator('[data-flag=has_audio]').click()
    p.wait_for_timeout(700)
    run.check('Lọc bài có giọng đọc', f.locator('[data-id]').count() == 1)
    f.locator('[data-level=B2]').click()
    run.wait(f, "!document.querySelector('[data-id]')")
    f.locator('[data-level=B2]').click()
    run.wait(f, "!!document.querySelector('[data-id]')")
    run.close_app()
    p.evaluate("localStorage.setItem('__net', '0')")
    f = run.go('/webapp/comunidad', 'comunidad.html')
    run.wait(f, "!!document.querySelector('#retry')")
    run.shot('c-7-offline')
    run.close_app()
    f = run.go('/webapp/leccion', 'leccion.html')
    ident = f.evaluate("LessonFiles.all().then((l) => l.find((x) => x.community).lessonId)")
    run.close_app()
    f = run.go('/webapp/leccion?id=' + ident, 'leccion.html')
    run.check('Mất mạng: bài đã tải vẫn mở và học được', f.locator('[data-open=dialogue]').count() == 1)
    run.close_app()
    p.evaluate("localStorage.setItem('__net', '1')")
    f = run.go('/webapp/comunidad', 'comunidad.html')
    run.wait(f, "!!document.querySelector('[data-id]')")
    f.locator('[data-id]').first.click()
    f.locator('#report').click()
    p.wait_for_timeout(300)
    run.shot('c-8-report')
    f.locator('[data-why=inappropriate]').click()
    run.wait(f, "!!document.querySelector('#rows') && !document.querySelector('[data-id]')")
    run.check('Báo cáo xong thì ẩn bài trên máy người báo cáo', any(s[1].endswith('/report') for s in run.sent))
    p.set_viewport_size({'width': 360, 'height': 740})
    f.evaluate("document.querySelectorAll('body *').forEach((e) => { e.dataset.fs = parseFloat(getComputedStyle(e).fontSize); }); document.querySelectorAll('[data-fs]').forEach((e) => e.style.setProperty('font-size', e.dataset.fs * 1.6 + 'px', 'important'))")
    p.wait_for_timeout(200)
    run.shot('c-9-big')
    run.check('Màn 360 px, chữ lớn: không tràn, không lộ khóa dịch', not f.evaluate(OVERFLOW) and not f.evaluate(RAW), f'{f.evaluate(OVERFLOW)} {f.evaluate(RAW)}')
    run.close_app()


def stop_sharing(run):
    f = run.go('/webapp/leccion?id=ai-share', 'leccion.html')
    run.wait(f, "!!document.querySelector('[data-share=off]')")
    f.locator('[data-share=off]').click()
    run.wait(f, "!!document.querySelector('[data-share=on]')")
    run.check('Ngừng chia sẻ được từ trong bài', any(s[1].endswith('/withdraw') for s in run.sent))
    run.close_app()
    run.page.evaluate("document.querySelector('#tabbar [data-view=settings]')?.click()")
    f = run.go('/webapp/comunidad', 'comunidad.html')
    f.locator('#share').check()
    run.page.wait_for_timeout(1500)
    n = [s[1] for s in run.sent if s[1].endswith('/lessons') and s[0] == 'POST']
    run.check('Bật tự chia sẻ không gửi lại bài đã ngừng', len(n) == 1, n)
    run.close_app()
    f = run.go('/webapp/leccion?id=ai-share', 'leccion.html')
    run.wait(f, "!!document.querySelector('[data-share=on]')")
    f.locator('[data-share=on]').click()
    run.page.wait_for_timeout(400)
    run.page.get_by_role('button', name='Chia sẻ', exact=True).last.click()
    run.wait(f, "!!document.querySelector('[data-share=off]')", 40)
    run.check('Chia sẻ lại được bài đã ngừng', True)
    run.close_app()


def main():
    srv = serve()
    lib = subprocess.Popen(['node', '--no-warnings', str(APP / 'tools' / 'community-library-worker' / 'dev_server.mjs'), str(PORT)], stdout=subprocess.DEVNULL)
    time.sleep(1.5)
    results = []
    try:
        with sync_playwright() as pw:
            opts = dict(viewport={'width': 390, 'height': 800}, locale='vi-VN', timezone_id='Asia/Ho_Chi_Minh', service_workers='block', args=['--autoplay-policy=no-user-gesture-required'])
            with tempfile.TemporaryDirectory() as t1, tempfile.TemporaryDirectory() as t2, tempfile.TemporaryDirectory() as t3:
                a, b, c = (pw.chromium.launch_persistent_context(t, **opts) for t in (t1, t2, t3))
                one, two, three = ShareRun(a), ShareRun(b), ShareRun(c, '')
                one.start('vi')
                author(one)
                two.start('en')
                reader(two)
                stop_sharing(one)
                three.start('vi')
                f = three.go('/webapp/leccion', 'leccion.html')
                three.check('Không có cấu hình kho: không hiện phần cộng đồng, không gọi mạng', f.locator('[data-community]').count() == 0 and not three.sent and not three.external)
                for r in (one, two, three):
                    r.check('Không có lỗi JavaScript, không gọi máy chủ lạ', not [e for e in r.errors if not re.search('40[0-9]|507|status of|INTERNET_DISCONNECTED', e)] and not r.external, f'{r.errors[:3]} {r.external[:3]}')
                    results += r.results
                for x in (a, b, c):
                    x.close()
    finally:
        lib.kill()
        srv.shutdown()
    print(f'\nE2E cộng đồng: {sum(results)}/{len(results)} đạt')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
