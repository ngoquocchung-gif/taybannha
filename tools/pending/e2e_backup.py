#!/usr/bin/env python3
import functools
import http.server
import json
import re
import sqlite3
import sys
import tempfile
import threading
import zipfile
from pathlib import Path

import e2e
from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parent.parent
WWW = APP / 'www'
PORT = 8772
SHOTS = APP / 'test-shots'
SHOTS.mkdir(exist_ok=True)
FAKE_KEY = 'AIzaSyTEST_BACKUP_KEY_0000000000000'
WORDS = ['V01001', 'V01002', 'V01003', 'V01004', 'V01005']
VI_ONLY = re.compile('[ăđơưạảãấầẩẫậắằẳẵặẹẻẽếềểễệịỉĩọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]', re.I)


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


SEED_IDB = r"""async () => {
  const open = (name, ver, up) => new Promise((res, rej) => { const r = indexedDB.open(name, ver); r.onupgradeneeded = () => up(r.result); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const done = (tx) => new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  const v6 = await open('vocab6000', 1, (db) => db.createObjectStore('kv'));
  let tx = v6.transaction('kv', 'readwrite');
  for (let i = 0; i < 3; i++) tx.objectStore('kv').put({ i, note: 'ghi chú ' + i }, 'test_kv_' + i);
  await done(tx); v6.close();
  const vip = await open('vozneli_lessons', 3, (db) => { if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio', { keyPath: 'jobId' }); if (!db.objectStoreNames.contains('lessons')) db.createObjectStore('lessons', { keyPath: 'jobId' }); });
  tx = vip.transaction(['audio', 'lessons'], 'readwrite');
  for (let i = 0; i < 2; i++) {
    const pcm = new Uint8Array(30000 + i); for (let j = 0; j < pcm.length; j++) pcm[j] = (j * 7 + i) & 255;
    tx.objectStore('audio').put({ jobId: 'job' + i, viBlob: new Blob([pcm], { type: 'audio/wav' }), enBlob: new Blob([pcm.slice(0, 1000)], { type: 'audio/wav' }), at: Date.now() });
    tx.objectStore('lessons').put({ jobId: 'job' + i, title: 'Bài thử ' + i, content: { words: ['a', 'b'] } });
  }
  await done(tx); vip.close();
  localStorage.setItem('test_marker', '42');
}"""

COUNT_IDB = r"""async () => {
  const out = {};
  const openX = (name) => new Promise((res) => { let created = false; const r = indexedDB.open(name); r.onupgradeneeded = (e) => { if (e.oldVersion === 0) { created = true; r.transaction.abort(); } }; r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
  for (const [name, stores] of [['vozneli_chat', ['msgs']], ['vocab6000', ['kv']], ['vozneli_lessons', ['audio', 'lessons']]]) {
    const db = await openX(name);
    for (const s of stores) {
      if (!db || !db.objectStoreNames.contains(s)) { out[name + '/' + s] = 0; continue; }
      out[name + '/' + s] = await new Promise((res) => { const r = db.transaction(s).objectStore(s).count(); r.onsuccess = () => res(r.result); r.onerror = () => res(-1); });
    }
    if (name === 'vozneli_lessons' && db && db.objectStoreNames.contains('audio')) {
      const rec = await new Promise((res) => { const r = db.transaction('audio').objectStore('audio').get('job1'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
      out.audio_job1 = rec && rec.viBlob instanceof Blob ? [rec.viBlob.size, rec.viBlob.type, Array.from(new Uint8Array(await rec.viBlob.slice(0, 4).arrayBuffer()))] : null;
    }
    db && db.close();
  }
  const st = await AppHost.apiFetch({ method: 'GET', url: '/api/v6/state', headers: {} });
  const j = JSON.parse(new TextDecoder().decode(st.body));
  out.favorites = (j.progress || []).filter((r) => r[10] === 1).length;
  out.test_marker = localStorage.getItem('test_marker');
  out.has_key = !!localStorage.getItem('vz_gemini_keys') && localStorage.getItem('vz_gemini_keys').includes('TEST_BACKUP');
  return out;
}"""


def main():
    srv = serve()
    results = []

    def check(name, ok, detail=''):
        results.append((name, bool(ok)))
        print(('✅' if ok else '❌'), name, detail)

    def fresh(browser, label, key='', locale='vi-VN'):
        ctx = browser.new_context(viewport={'width': 400, 'height': 860}, accept_downloads=True, locale=locale)
        ctx.route(re.compile(r'https://.*\.googleapis\.com/.*'), lambda r: r.fulfill(status=503, body='{}'))
        page = ctx.new_page()
        page.on('dialog', lambda d: d.accept())
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.goto(f'http://127.0.0.1:{PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=15000)
        page.fill('#oName', label)
        if key:
            page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", key)
        page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        page.wait_for_timeout(2500)
        return ctx, page, errs

    def api_fav(page, wid):
        return page.evaluate("""async (wid) => { const r = await AppHost.apiFetch({ method: 'POST', url: '/api/v6/favorite', headers: { 'content-type': 'application/json' }, bodyText: JSON.stringify({ word_id: wid, favorite: true }) }); return r.status || (r.meta && r.meta.status) || 200; }""", wid)

    def open_settings(page):
        page.click('#tabbar [data-view=settings]')
        page.wait_for_selector('#fExport', timeout=10000)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctxA, A, errsA = fresh(browser, 'Tester', FAKE_KEY)
        for w in WORDS:
            api_fav(A, w)
        A.evaluate(SEED_IDB)
        before = A.evaluate(COUNT_IDB)
        print('   máy A:', json.dumps(before, ensure_ascii=False))
        check('Máy A có dữ liệu thử ở mọi phần', before['favorites'] == 5 and before['vozneli_chat/msgs'] > 0 and before['vocab6000/kv'] >= 3
              and before['vozneli_lessons/audio'] == 2 and before['vozneli_lessons/lessons'] == 2 and before['has_key'], json.dumps(before, ensure_ascii=False))
        open_settings(A)
        A.click('#fExport')
        A.wait_for_selector('#bkFull', timeout=5000)
        A.check('#bkAudio')
        with A.expect_download(timeout=60000) as dl:
            A.click('#bkFull')
        full = SHOTS / 'backup_test.eatbackup'
        dl.value.save_as(str(full))
        data = full.read_bytes()
        check('Xuất .eatbackup: tải về được, là file ZIP', data[:4] == b'PK\x03\x04', f'{len(data)} byte, tên {dl.value.suggested_filename}')
        check('File sao lưu KHÔNG chứa API key', FAKE_KEY.encode() not in data and b'vz_gemini_keys' not in data)
        with zipfile.ZipFile(full) as z:
            names = z.namelist()
            mf = json.loads(z.read('manifest.json'))
            check('ZIP chuẩn (python zipfile testzip OK) + đủ phần', z.testzip() is None and 'vozneli.db' in names and 'localStorage.json' in names
                  and all(f'idb/{n}.json' in names for n in ('vozneli_chat', 'vocab6000', 'vozneli_lessons')), ', '.join(sorted(n for n in names if not n.startswith('blobs/'))))
            check('manifest có phiên bản định dạng, build, số bản ghi', mf.get('format') == 'eatbackup' and mf.get('format_version') == 1 and mf.get('build') and mf.get('include_audio') is True, json.dumps(mf.get('counts'), ensure_ascii=False))
            check('Có audio Blob khi chọn "kèm audio"', sum(1 for n in names if n.startswith('blobs/vozneli_lessons/audio/')) == 4)
        A.click('#fExport')
        A.wait_for_selector('#bkDb', timeout=5000)
        with A.expect_download(timeout=60000) as dl2:
            A.click('#bkDb')
        dbfile = SHOTS / 'backup_test.db'
        dl2.value.save_as(str(dbfile))
        check('Xuất .db kiểu cũ vẫn chạy', dbfile.read_bytes()[:15] == b'SQLite format 3')
        ctxA.close()

        ctxB, B, errsB = fresh(browser, 'Other')
        empty = B.evaluate(COUNT_IDB)
        check('Máy B trước khi nhập: chưa có dữ liệu của A', empty['favorites'] == 0 and empty['vocab6000/kv'] == 0 and empty['vozneli_lessons/audio'] == 0, json.dumps(empty, ensure_ascii=False))
        open_settings(B)
        with B.expect_file_chooser() as fc:
            B.click('#fImport')
        with B.expect_navigation(timeout=60000):
            fc.value.set_files(str(full))
        B.wait_for_selector('#boot', state='hidden', timeout=120000)
        B.wait_for_timeout(2500)
        after = B.evaluate(COUNT_IDB)
        print('   máy B sau nhập:', json.dumps(after, ensure_ascii=False))
        check('SQLite về đủ (5 từ yêu thích)', after['favorites'] == 5)
        check('IndexedDB gộp đủ: tin chat ≥ máy A, 6000 từ, bài VIP, audio', after['vozneli_chat/msgs'] >= before['vozneli_chat/msgs'] and after['vocab6000/kv'] >= 3
              and after['vozneli_lessons/audio'] == 2 and after['vozneli_lessons/lessons'] == 2)
        check('Audio Blob khôi phục đúng kích thước, kiểu, nội dung', after['audio_job1'] == before['audio_job1'], f"{after['audio_job1']}")
        check('localStorage khôi phục, API key KHÔNG bị chép sang máy mới', after['test_marker'] == '42' and not after['has_key'])
        ctxB.close()

        ctxC, C, errsC = fresh(browser, 'Third')
        open_settings(C)
        with C.expect_file_chooser() as fc:
            C.click('#fImport')
        with C.expect_navigation(timeout=60000):
            fc.value.set_files(str(dbfile))
        C.wait_for_selector('#boot', state='hidden', timeout=120000)
        C.wait_for_timeout(2000)
        c_after = C.evaluate(COUNT_IDB)
        check('Nhập .db kiểu cũ: tiến độ SQLite về đủ', c_after['favorites'] == 5, json.dumps(c_after, ensure_ascii=False))
        bad = SHOTS / 'backup_bad.eatbackup'
        b = bytearray(data); b[len(b) // 2] ^= 0xFF; b[len(b) // 3] ^= 0xFF
        bad.write_bytes(bytes(b))
        open_settings(C)
        with C.expect_file_chooser() as fc:
            C.click('#fImport')
        fc.value.set_files(str(bad))
        C.wait_for_timeout(2500)
        toast = C.inner_text('#toast') if C.is_visible('#toast') else ''
        check('File .eatbackup hỏng → báo lỗi tiếng Việt, dữ liệu giữ nguyên', ('hỏng' in toast or 'Không' in toast) and C.evaluate(COUNT_IDB)['favorites'] == 5, toast)
        ctxC.close()
        def export_full(page, dest):
            open_settings(page)
            page.click('#fExport')
            page.wait_for_selector('#bkFull', timeout=5000)
            page.check('#bkAudio')
            with page.expect_download(timeout=60000) as d:
                page.click('#bkFull')
            d.value.save_as(str(dest))
            return dest.read_bytes()

        def db_lang(blob_path):
            with zipfile.ZipFile(blob_path) as z, tempfile.TemporaryDirectory() as tmp:
                z.extract('vozneli.db', tmp)
                con = sqlite3.connect(Path(tmp) / 'vozneli.db')
                row = (con.execute('select language from user_settings').fetchone(), con.execute('select native_language from user_profiles').fetchone(),
                       con.execute('select language_support from students').fetchone())
                con.close()
                ls = json.loads(z.read('localStorage.json'))
            return [r[0] if r else None for r in row], ls

        ctxJ, J, errsJ = fresh(browser, 'Tester', FAKE_KEY, 'ja-JP')
        check('Test 9: máy ja-JP tự nhận tiếng Nhật', J.evaluate('AppI18n.ui()') == 'ja' and J.evaluate('document.documentElement.lang') == 'ja')
        J.evaluate("async () => { await AppI18n.setLang('fr'); }")
        J.wait_for_timeout(1500)
        for w in WORDS:
            api_fav(J, w)
        J.evaluate(SEED_IDB)
        open_settings(J)
        J.click('#pfSupport')
        J.wait_for_selector('.pf-choices [data-i="2"]', timeout=5000)
        J.click('.pf-choices [data-i="2"]')
        J.wait_for_timeout(1500)
        fr_file = SHOTS / 'backup_fr.eatbackup'
        fr_data = export_full(J, fr_file)
        check('Bản sao lưu đa ngôn ngữ không chứa API key', FAKE_KEY.encode() not in fr_data and b'vz_gemini_keys' not in fr_data)
        langs, ls = db_lang(fr_file)
        pref = json.loads(ls.get('vz_lang') or '{}') if isinstance(ls, dict) else {}
        check('Bản sao lưu giữ ngôn ngữ sử dụng: localStorage vz_lang = fr, SQLite language = native_language = fr, chế độ immersion',
              pref.get('lang') == 'fr' and langs == ['fr', 'fr', 'immersion'], f'{pref} {langs}')
        ctxJ.close()

        ctxK, K, errsK = fresh(browser, 'Other', '', 'ko-KR')
        check('Máy ko-KR trước khi nhập tự nhận tiếng Hàn', K.evaluate('AppI18n.ui()') == 'ko')
        open_settings(K)
        with K.expect_file_chooser() as fc:
            K.click('#fImport')
        with K.expect_navigation(timeout=60000):
            fc.value.set_files(str(fr_file))
        K.wait_for_selector('#boot', state='hidden', timeout=120000)
        K.wait_for_timeout(2500)
        st = K.evaluate("() => ({ ui: AppI18n.ui(), support: AppI18n.support(), pref: AppI18n.pref(), lang: document.documentElement.lang })")
        check('Khôi phục trên máy ko-KR: giao diện và giải thích vẫn French, không quay về Korean',
              st['ui'] == 'fr' and st['support'] == 'fr' and st['pref']['lang'] == 'fr' and st['lang'] == 'fr', json.dumps(st))
        k_after = K.evaluate(COUNT_IDB)
        check('Khôi phục: tiến độ, IndexedDB và audio còn nguyên, API key không bị chép sang',
              k_after['favorites'] == 5 and k_after['vocab6000/kv'] >= 3 and k_after['vozneli_lessons/audio'] == 2 and not k_after['has_key'], json.dumps(k_after, ensure_ascii=False))
        again = SHOTS / 'backup_fr_again.eatbackup'
        export_full(K, again)
        langs2, ls2 = db_lang(again)
        check('Xuất lại sau khi khôi phục: SQLite vẫn fr / fr / immersion', langs2 == ['fr', 'fr', 'immersion'], str(langs2))
        bad_fr = SHOTS / 'backup_bad_fr.eatbackup'
        bb = bytearray(fr_data); bb[len(bb) // 2] ^= 0xFF; bb[len(bb) // 3] ^= 0xFF
        bad_fr.write_bytes(bytes(bb))
        open_settings(K)
        with K.expect_file_chooser() as fc:
            K.click('#fImport')
        fc.value.set_files(str(bad_fr))
        K.wait_for_timeout(2500)
        toast_fr = K.inner_text('#toast') if K.is_visible('#toast') else ''
        check('File hỏng trên giao diện French: báo lỗi bằng tiếng Pháp, không lẫn tiếng Việt, dữ liệu giữ nguyên',
              bool(toast_fr.strip()) and not VI_ONLY.search(toast_fr) and K.evaluate(COUNT_IDB)['favorites'] == 5, toast_fr)
        ctxK.close()
        for label, errs in (('A', errsA), ('B', errsB), ('C', errsC), ('J', errsJ), ('K', errsK)):
            check(f'Không có lỗi JS trên máy {label}', not errs, '; '.join(errs)[:300])
        browser.close()
    srv.shutdown()
    ok = sum(1 for _, x in results if x)
    print(f'\n{ok}/{len(results)} passed')
    sys.exit(0 if ok == len(results) else 1)


if __name__ == '__main__':
    main()
