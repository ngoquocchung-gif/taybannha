#!/usr/bin/env python3
import functools
import http.server
import json
import re
import sys
import threading
import time
from pathlib import Path

import e2e
from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parent.parent
WWW = APP / 'www'
PORT = 8775
SHOTS = APP / 'test-shots'
SHOTS.mkdir(exist_ok=True)
GOOD = 'AIzaSyTEST_UX_GOOD_KEY_000000000000000'
BAD = 'AIzaSyTEST_UX_BAD_KEY_1111111111111111'
DAY = 86400000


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


def wait_js(page, expr, timeout=30000):
    end = time.time() + timeout / 1000
    while not page.evaluate(expr):
        if time.time() > end:
            raise TimeoutError('wait_js hết giờ: ' + expr[:80])
        page.wait_for_timeout(200)


SEED = r"""async (DAY) => {
  const open = (name, ver, up) => new Promise((res, rej) => { const r = indexedDB.open(name, ver); r.onupgradeneeded = () => up(r.result); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const db = await open('vozneli_lessons', 3, (d) => { if (!d.objectStoreNames.contains('audio')) d.createObjectStore('audio', { keyPath: 'jobId' }); if (!d.objectStoreNames.contains('lessons')) d.createObjectStore('lessons', { keyPath: 'jobId' }); });
  const tx = db.transaction(['audio', 'lessons'], 'readwrite');
  const now = Date.now();
  // old1: bài mới (5 ngày) ; old2: 100 ngày, createdAt ở bản ghi audio ; old3: 200 ngày, audio không có createdAt → lấy theo bài ; leg: bài cũ 2 file vi/en 120 ngày
  const ages = { fresh: 5, old2: 100, old3: 200, leg: 120 };
  for (const [id, age] of Object.entries(ages)) {
    const at = now - age * DAY;
    tx.objectStore('lessons').put({ jobId: id, createdAt: at, lesson: { title: 'Bài ' + id }, imageBlob: new Blob([new Uint8Array(2000)], { type: 'image/png' }) });
    const big = new Blob([new Uint8Array(40000)], { type: 'audio/wav' });
    const rec = id === 'leg' ? { jobId: id, viBlob: big, enBlob: new Blob([new Uint8Array(10000)]), createdAt: at }
      : { jobId: id, audioBlob: big, audioDurationMs: 2000, audioTimeline: { segments: [] } };
    if (id !== 'old3') rec.createdAt = at;
    tx.objectStore('audio').put(rec);
  }
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  db.close();
}"""

COUNT = r"""async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('vozneli_lessons'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
  const all = (s) => new Promise((res) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result); });
  const a = await all('audio'), l = await all('lessons'); db.close();
  return { audio: a.map((x) => x.jobId).sort(), lessons: l.map((x) => x.jobId).sort(), images: l.filter((x) => x.imageBlob && x.imageBlob.size).length };
}"""


def main():
    srv = serve()
    results = []
    net = {'google': []}

    def check(name, ok, detail=''):
        results.append((name, bool(ok)))
        print(('✅' if ok else '❌'), name, detail)

    def route_google(route):
        req = route.request
        net['google'].append(req.url)
        if req.url.startswith('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1'):
            key = req.headers.get('x-goog-api-key', '')
            if key == GOOD:
                return route.fulfill(status=200, content_type='application/json', body='{"models":[{"name":"models/x"}]}')
            return route.fulfill(status=400, content_type='application/json', body=json.dumps({'error': {'code': 400, 'status': 'INVALID_ARGUMENT', 'message': 'API key not valid. Please pass a valid API key.', 'details': [{'reason': 'API_KEY_INVALID'}]}}))
        return route.fulfill(status=503, body='{}')

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(locale='vi-VN', viewport={'width': 400, 'height': 860})
        ctx.route(re.compile(r'https://[^/]*googleapis\.com/.*'), route_google)
        page = ctx.new_page()
        native = []
        page.on('dialog', lambda d: (native.append(d.message), d.dismiss()))
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: m.type == 'error' and errs.append('console: ' + m.text))
        page.goto(f'http://127.0.0.1:{PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=15000)
        page.fill('#oName', 'UX')
        page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", GOOD)
        page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        page.evaluate("(k) => { const a = JSON.parse(localStorage.getItem('vz_gemini_keys') || '[]'); a.push(k); localStorage.setItem('vz_gemini_keys', JSON.stringify(a)); }", BAD)
        page.evaluate(SEED, DAY)
        wait_js(page, '!!(window.AppHost && AppHost.dialog)', 20000)
        page.wait_for_timeout(1500)

        page.click('#tabbar [data-view=settings]')
        page.wait_for_selector('#fStorageBox', timeout=10000)
        page.click('#fStorageBox > summary')
        page.wait_for_selector('#fPrune', timeout=30000)
        txt = page.inner_text('#fStorage')
        check('Mục Dung lượng hiện tổng app (estimate), CSDL, bài AI, sao lưu, audio IndexedDB', all(s in txt for s in ('Tổng app đang dùng', 'Cơ sở dữ liệu học tập', 'Bài AI lưu trên máy', 'Bản sao lưu tự động', 'Audio bài học AI')), txt.replace('\n', ' | ')[:300])
        check('Đếm đúng 4 bài có audio trong IndexedDB', '4 bài có audio' in txt)
        page.screenshot(path=str(SHOTS / 'ux_storage.png'), full_page=False)
        page.select_option('#fPruneDays', '90')
        page.click('#fPrune')
        page.wait_for_selector('#sheet:not([hidden]) [data-dlg]', timeout=5000)
        msg = page.inner_text('#sheetCard')
        check('Bước 2: hộp xác nhận nêu số bài + dung lượng, nói rõ nội dung bài vẫn còn', 'Xóa audio của 3 bài' in msg and 'Nội dung bài vẫn còn' in msg, msg.replace('\n', ' ')[:200])
        page.screenshot(path=str(SHOTS / 'ux_prune_confirm.png'))
        page.click('#sheetCard button:has-text("Giữ lại")')
        page.wait_for_timeout(400)
        c0 = page.evaluate(COUNT)
        check('Bấm "Giữ lại" → không xóa gì', len(c0['audio']) == 4, json.dumps(c0))
        page.click('#fPrune')
        page.wait_for_selector('#sheet:not([hidden]) [data-dlg]', timeout=5000)
        page.click('#sheetCard button:has-text("Xóa audio")')
        wait_js(page, "document.querySelector('#toast') && !document.querySelector('#toast').hidden && /Đã xóa audio/.test(document.querySelector('#toast').textContent)", 10000)
        c1 = page.evaluate(COUNT)
        check('Xác nhận → chỉ xóa audio bài > 90 ngày (cả bài 2 file cũ và bài thiếu createdAt ở audio)', c1['audio'] == ['fresh'], json.dumps(c1))
        check('Nội dung bài + ảnh giữ nguyên (4 bài, 4 ảnh)', c1['lessons'] == ['fresh', 'leg', 'old2', 'old3'] and c1['images'] == 4)
        page.wait_for_selector('#fPrune', timeout=10000)
        check('Mục Dung lượng tự đo lại sau khi dọn', '1 bài có audio' in page.inner_text('#fStorage'))
        page.click('#fPrune')
        page.wait_for_timeout(500)
        t = page.inner_text('#toast')
        check('Không còn bài cũ → báo, không mở hộp xác nhận; giữ lựa chọn 90 ngày sau khi đo lại', page.is_hidden('#sheet') and 'Không có audio' in t and '90 ngày' in t, t)

        net['google'].clear()
        page.click('#fKeyCheck')
        page.wait_for_selector('#fKeyRes .cfres', timeout=20000)
        wait_js(page, "document.querySelectorAll('#fKeyRes .cfres').length >= 2", 10000)
        res = page.inner_text('#fKeyRes')
        check('Kiểm tra key: ✅ key đúng, ❌ key sai + lý do tiếng Việt', '✅ Key 1' in res and '❌ Key 2' in res and 'key không đúng' in res, res.replace('\n', ' | ')[:300])
        check('Chỉ gọi models?pageSize=1, mỗi key 1 lần (không generateContent)', len(net['google']) == 2 and all('models?pageSize=1' in u for u in net['google']), str(net['google']))
        check('Key không hiện trên màn hình và không nằm trên URL', GOOD not in res and BAD not in res and not any(GOOD in u or BAD in u for u in net['google']))
        page.screenshot(path=str(SHOTS / 'ux_keycheck.png'))

        ctx.set_offline(True)
        page.wait_for_timeout(300)
        net['google'].clear()
        page.click('#fKeyCheck')
        page.wait_for_selector('#sheet:not([hidden])', timeout=5000)
        off = page.inner_text('#sheetCard')
        check('Offline + Kiểm tra key → báo ngay, không gọi mạng', 'offline' in off and not net['google'], off[:120])
        page.click('#okBtn')
        ctx.set_offline(False)

        page.evaluate("AppHost.openWebApp('/webapp/api-key.html', 'Key')")
        page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
        fr = None
        for _ in range(60):
            fr = next((f for f in page.frames if '/webapp/api-key.html' in f.url), None)
            if fr and fr.evaluate('!!window.AppWebView'):
                break
            page.wait_for_timeout(200)
        fr.evaluate("window.__r = {}; AppWebView.showPopup({ title: 'Xóa bài?', message: 'Thử hộp thoại', buttons: [{ id: 'keep', type: 'cancel', text: 'Giữ' }, { id: 'del', type: 'destructive', text: 'Xóa' }] }, (id) => { window.__r.popup = id; })")
        page.wait_for_selector('#sheet:not([hidden]) [data-dlg]', timeout=5000)
        page.wait_for_timeout(450)
        check('AppWebView.showPopup → hiện bằng sheet của app (trên WebApp), đúng tiêu đề/nút', 'Xóa bài?' in page.inner_text('#sheetCard') and page.locator('#sheetCard .btn.danger').count() == 1)
        page.screenshot(path=str(SHOTS / 'ux_webapp_popup.png'))
        page.click('#sheetCard button:has-text("Xóa")')
        wait_js(fr, "window.__r.popup !== undefined", 5000)
        check('Callback WebApp nhận id nút đã bấm', fr.evaluate('window.__r.popup') == 'del')
        fr.evaluate("AppWebView.showConfirm('Chắc chưa?', (ok) => { window.__r.confirm = ok; })")
        page.wait_for_selector('#sheet:not([hidden]) [data-dlg]', timeout=5000)
        page.mouse.click(200, 40)
        wait_js(fr, "window.__r.confirm !== undefined", 5000)
        check('Chạm ra ngoài sheet → confirm trả false (callback không treo)', fr.evaluate('window.__r.confirm') is False)
        fr.evaluate("document.getElementById('check').click()")
        wait_js(fr, "/2\\. /.test(document.getElementById('status').textContent) && !document.getElementById('check').disabled", 15000)
        st = fr.evaluate("document.getElementById('status').textContent")
        check('Trang Gemini API Key (WebApp): kiểm tra key hiện lý do tiếng Việt từ bảng lỗi chung', '✅ dùng được' in st and 'key không đúng' in st and GOOD not in st and BAD not in st, st.replace('\n', ' | ')[:240])
        fe = fr.evaluate("AppWebView.friendlyError(429, '{\"error\":{\"status\":\"RESOURCE_EXHAUSTED\"}}')")
        check('AppWebView.friendlyError(429) → câu tiếng Việt từ bảng lỗi chung', '429' not in fe and 'giới hạn' in fe and 'Đợi' in fe and 'key' in fe.lower(), fe)
        page.evaluate('window.__appHardwareBack()')
        page.wait_for_timeout(600)
        for code in ('de', 'ru', 'ar'):
            page.evaluate('c => window.AppI18n.setLang(c)', code)
            page.wait_for_timeout(1200)
            page.click('#tabbar [data-view=settings]')
            page.wait_for_selector('#fStorageBox', timeout=10000)
            if not page.evaluate("document.querySelector('#fStorageBox').open"):
                page.click('#fStorageBox > summary')
            page.wait_for_selector('#fPrune', timeout=30000)
            page.wait_for_timeout(500)
            cat = json.loads((APP / 'bot' / 'i18n' / code / 'app.json').read_text(encoding='utf-8'))
            st = page.evaluate("""() => ({lang: document.documentElement.lang, dir: document.documentElement.dir,
                over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                storage: document.getElementById('fStorage').innerText,
                cut: [...document.querySelectorAll('#tabbar button, #vSettings button')].filter(b => b.offsetParent && b.scrollWidth - b.clientWidth > 1).map(b => b.innerText.trim().slice(0, 30))})""")
            want = cat['app.render_storage_box.tong_app_dang_dung'].split('{')[0].strip()
            check(f'{code}: đổi ngôn ngữ lúc chạy → <html lang/dir> đúng, mục Dung lượng theo ngôn ngữ mới', st['lang'] == code and st['dir'] == ('rtl' if code == 'ar' else 'ltr') and want in st['storage'], f"{st['lang']} {st['dir']} {st['storage'][:80]!r}")
            check(f'{code}: Cá nhân không tràn ngang, nút không bị cắt chữ', st['over'] <= 1 and not st['cut'], f"{st['over']} {st['cut'][:4]}")
            page.screenshot(path=str(SHOTS / f'ux_lang_{code}.png'))
        page.evaluate("window.AppI18n.setLang('vi')")
        page.wait_for_timeout(800)
        check('Không có hộp thoại alert/confirm gốc của WebView', not native, str(native))
        bad_errs = [e for e in errs if 'net::ERR_INTERNET_DISCONNECTED' not in e and 'Failed to load resource' not in e]
        check('Không có lỗi JS/CSP trên trang', not bad_errs, ' | '.join(bad_errs)[:400])
        browser.close()
    srv.shutdown()
    ok = sum(1 for _, x in results if x)
    print(f'\n{ok}/{len(results)} OK')
    sys.exit(0 if ok == len(results) else 1)


if __name__ == '__main__':
    main()
