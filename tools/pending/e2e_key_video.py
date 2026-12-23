#!/usr/bin/env python3
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8793
VIDEO_URL = re.search(r"const KEY_VIDEO_URL = '([^']+)'", (Path(__file__).resolve().parent.parent / 'src' / 'app.js').read_text(encoding='utf-8')).group(1)
VIDEO_ID = re.search(r'(?:shorts/|youtu\.be/|embed/|[?&]v=)([\w-]{11})', VIDEO_URL).group(1)
STUDIO = 'https://aistudio.google.com/apikey'
YT_STUB = """<!doctype html><title>yt</title><body style="margin:0;background:#111;color:#fff">player
<script>addEventListener('message', function (e) { var d = {}; try { d = JSON.parse(e.data); } catch (x) {}
if (d.event === 'listening') parent.postMessage(JSON.stringify(window.__MODE__ === 'error' ? { event: 'onError', info: 153 } : { event: 'onReady', info: null }), '*'); });</script>"""


def main():
    srv = e2e.serve()
    results = []

    def check(name, ok, detail=''):
        results.append(bool(ok))
        print(('✅' if ok else '❌'), name, detail)

    mode = {'v': 'ready', 'hits': []}

    def yt(route):
        mode['hits'].append(route.request.url)
        body = YT_STUB.replace('window.__MODE__', repr(mode['v']))
        route.fulfill(status=200, content_type='text/html', body=body)

    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, locale='vi-VN')
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
        ctx.route(re.compile(r'https://www\.youtube\.com/.*'), yt)
        ctx.add_init_script("window.__opened = []; window.open = function (u) { window.__opened.push(String(u)); return null; };")
        p = ctx.new_page()
        errs = []
        p.on('pageerror', lambda e: errs.append(str(e)))
        p.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        p.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(p)
        p.fill('#oName', 'Chung'); p.click('#oGo')
        p.wait_for_selector('#keyWarn:not([hidden])', timeout=60000)
        p.wait_for_timeout(800)
        ev = p.evaluate
        kind = lambda: ev("document.getElementById('sheet').hidden ? '' : document.getElementById('sheetCard').dataset.kind")
        yt_frames = lambda: ev("document.querySelectorAll('iframe[src*=\"youtube.com\"]').length")
        opened = lambda: ev('window.__opened')
        order = "(sel) => [...document.querySelectorAll(sel)].map((b) => b.textContent.trim())"

        check('Banner trang chính mặc định thu gọn', not p.is_visible('#keyWarn [data-kb="video"]'))
        p.click('#keyWarn .kb-head'); p.wait_for_timeout(300)
        labels = ev(order, '#keyWarn .kb-act button')
        check('Banner trang chính: Nhập API key · Mở Google AI Studio · Xem video (không còn “Cách lấy key”)',
              len(labels) == 3 and labels[0] == 'Nhập API key' and labels[1] == 'Mở Google AI Studio' and 'video hướng dẫn' in labels[2], labels)
        low = ev("(() => { const r = (k) => document.querySelector('#keyWarn [data-kb=\"' + k + '\"]').getBoundingClientRect(); return r('video').top >= Math.max(r('enter').bottom, r('studio').bottom); })()")
        check('Nút xem video nằm phía dưới hai nút', low)
        p.click('#keyWarn [data-kb="studio"]'); p.wait_for_timeout(300)
        check('“Mở Google AI Studio” mở đúng trang lấy key', opened() == [STUDIO], opened())
        check('Chưa bấm xem: chưa tạo iframe YouTube nào', yt_frames() == 0 and not mode['hits'])
        p.click('#keyWarn [data-kb="video"]'); p.wait_for_timeout(1200)
        info = ev("""(() => { const f = document.querySelector('#kvFrame iframe'), box = document.getElementById('kvFrame').getBoundingClientRect(), x = document.querySelector('#sheetCard .sh-x').getBoundingClientRect();
          return { src: f.src, title: f.title, ref: f.referrerPolicy, allow: f.getAttribute('allow'), ratio: box.width / box.height, inView: box.top >= 0 && box.bottom <= innerHeight, w: box.width, closeVis: x.top >= 0 && x.bottom <= innerHeight }; })()""")
        check('Bấm nút → mở bảng video ngay trong ứng dụng', kind() == 'key-video')
        check(f'Đúng video {VIDEO_ID}, nhúng youtube.com/embed với playsinline=1&rel=0', info['src'].startswith(f'https://www.youtube.com/embed/{VIDEO_ID}?playsinline=1&rel=0'), info['src'])
        check('Không tự phát (không có autoplay), có title và chính sách referrer', 'autoplay' not in info['src'] and info['title'] and info['ref'] == 'strict-origin-when-cross-origin', info)
        check('Khung dọc 9:16, vừa màn hình điện thoại, không che nút đóng', abs(info['ratio'] - 9 / 16) < 0.02 and info['inView'] and info['closeVis'], info)
        check('YouTube sẵn sàng → không hiện thông báo lỗi', ev("document.getElementById('kvErr').hidden"))
        p.keyboard.press('Escape'); p.wait_for_timeout(500)
        check('Escape đóng video, gỡ iframe (dừng phát ngay)', yt_frames() == 0 and kind() == '', kind())
        p.click('#keyWarn [data-kb="video"]'); p.wait_for_timeout(800)
        src2 = ev("document.querySelector('#kvFrame iframe').src")
        r = ev("window.__appHardwareBack()"); p.wait_for_timeout(400)
        check('Nút Back của Android đóng video, iframe bị gỡ', r == 'sheet' and yt_frames() == 0, r)
        check('Mở lại: phát lại từ đầu (nguồn không có tham số thời gian)', src2 == info['src'] and 'start=' not in src2 and 't=' not in src2.split('?', 1)[1].replace('rel=', '').replace('playsinline=', ''))

        mode['v'] = 'error'
        p.click('#keyWarn [data-kb="video"]'); p.wait_for_timeout(1500)
        check('WebView không phát được (YouTube báo lỗi) → hiện thông báo dễ hiểu', ev("!document.getElementById('kvErr').hidden") and 'YouTube' in p.inner_text('#kvErr'))
        p.click('#sheetCard [data-kv="yt"]'); p.wait_for_timeout(600)
        check('Nút “Mở trên YouTube” mở đúng link video', opened()[-1] == VIDEO_URL and yt_frames() == 0, opened())
        p.keyboard.press('Escape'); p.wait_for_timeout(300)
        if kind():
            ev("window.__appHardwareBack()")
        mode['v'] = 'ready'

        ev("AppHost.openKeys({ from: 'test' })"); p.wait_for_timeout(500)
        check('Bảng Nhập API key: không còn nút xem video', kind() == 'keys' and p.is_visible('#sheetCard #ksInput') and 'video' not in p.inner_text('#sheetCard').lower(), p.inner_text('#sheetCard')[:200])
        p.click('#sheetCard .sh-x'); p.wait_for_timeout(400)

        def frame(url, ready):
            ev('(u) => AppHost.openWebApp(u)', url)
            end = time.time() + 30
            while time.time() < end:
                el = p.query_selector('#waFrame'); fr = el.content_frame() if el else None
                try:
                    if fr and url.split('/')[-1].replace('-', '_') in fr.url.replace('-', '_') and fr.query_selector(ready):
                        return fr
                except Exception:
                    pass
                p.wait_for_timeout(200)
            raise AssertionError('không mở được ' + url)

        def close_webapp():
            ev('AppHost.closeWebApp()'); p.wait_for_timeout(400)

        fr = frame('/webapp/api-key', '#openStudio')
        check('api-key.html: còn nút mở Google AI Studio, không còn nút xem video', not fr.query_selector('#openVideo') and 'video' not in fr.inner_text('body').lower() and bool(fr.query_selector('.mock')), '')
        close_webapp()

        for url, sel, name in (('/webapp/hoc-homnay', '.app-keyban [data-k="video"]', 'Banner trang Bài học AI'),
                               ('/webapp/speaking', '.ex-warn [data-video]', 'Hộp báo thiếu key ở trang luyện Nói')):
            fr = frame(url, sel)
            if not fr.is_visible(sel):
                fr.click('.app-keyban .kb-c' if 'app-keyban' in sel else '.ex-fold-h'); p.wait_for_timeout(300)
            box = fr.inner_text('.app-keyban' if 'app-keyban' in sel else '.ex-warn')
            check(f'{name}: có “Mở Google AI Studio” và “Xem video hướng dẫn”', 'Mở Google AI Studio' in box and 'Xem video hướng dẫn' in box and not any('Cách lấy key' in b for b in fr.locator('.app-keyban button, .ex-warn button').all_inner_texts()), box.replace('\n', ' | ')[:200])
            before = len(opened())
            fr.click('.app-keyban [data-k="studio"]' if 'app-keyban' in sel else '.ex-warn [data-studio]'); p.wait_for_timeout(300)
            check(f'{name}: nút Studio mở trang lấy key', opened()[before:] == [STUDIO], opened()[before:])
            fr.click(sel); p.wait_for_timeout(1000)
            check(f'{name}: nút video mở bảng video trên trang (không rời trang)', kind() == 'key-video' and yt_frames() == 1 and url.split('/')[-1].replace('-', '_') in fr.url.replace('-', '_'))
            p.keyboard.press('Escape'); p.wait_for_timeout(400)
            check(f'{name}: đóng video → vẫn ở trang', yt_frames() == 0 and not ev("document.getElementById('webapp').hidden"))
            close_webapp()
        check('Không có lỗi JS', not errs, ' | '.join(errs[:3]))
        b.close()
    srv.shutdown()
    print(f'\n{sum(results)}/{len(results)} passed')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
