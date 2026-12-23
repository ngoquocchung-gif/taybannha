#!/usr/bin/env python3
import json
import os
import re
import secrets
import socket
import subprocess
import sys
import time
import types
import urllib.request
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(APP / 'bot'), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
import logging
logging.disable(logging.CRITICAL)
from system import community_library as cl
from playwright.sync_api import sync_playwright

WEB = APP / 'bot' / 'webapp'
ORIGIN = 'https://app.test'
LIB = 'https://lib.e2e.workers.dev'
VI = json.loads((APP / 'bot' / 'i18n' / 'vi' / 'app.json').read_text(encoding='utf-8'))
I18N_STUB = ('<script>window.AppI18n={t:(k,v)=>String(' + json.dumps(VI, ensure_ascii=False).replace('</', '<\\/') +
             '[k]||k).replace(/\\{(\\w+)\\}/g,(m,n)=>v&&n in v?v[n]:(n==="support_lang"?"Tiếng Việt":m)),apply(r){(r||document).querySelectorAll("[data-i18n]").forEach(e=>{e.textContent=this.t(e.dataset.i18n)});(r||document).querySelectorAll("[data-i18n-attr]").forEach(e=>e.dataset.i18nAttr.split(";").forEach(p=>{const[a,k]=p.split(":");if(a&&k)e.setAttribute(a.trim(),this.t(k.trim()))}))},support:()=>"vi",ui:()=>"vi",'
             'nameOf:(c)=>c==="vi"?"Tiếng Việt":c,onChange(){},fmt:{date:(d)=>d.toLocaleDateString("vi-VN")}};</script>')
BRIDGE = (APP / 'src' / 'community.js').read_text(encoding='utf-8') + """
window.AppWebView = { community: {
  state: () => window.AppCommunity.state(),
  call: (name, ...args) => window.AppCommunity.api[name](...args),
  sync: () => window.AppCommunity.syncOnce(),
}, showConfirm: (m, cb) => cb(true), showPopup: (p, cb) => cb(p.buttons[0].id) };
"""
STATE = {'py': [], 'missing': []}


def free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    port = s.getsockname()[1]
    s.close()
    return port


def lesson(title, place, words):
    return {'title': title, 'category': 'travel', 'situation': place,
            'introduction_en': f'In this lesson you practise useful English for {place}, with polite questions and short natural answers.',
            'introduction_vi': f'Bài này luyện tiếng Anh dùng ở {place}.',
            'vocabulary': [{'word': w, 'meaning_vi': f'nghĩa của {w}', 'example': f'Excuse me, where can I find the {w} near {place}?'} for w in words],
            'situations': [{'title': 'Scene 1', 'context_vi': 'Bạn hỏi nhân viên.', 'dialogue': [
                {'speaker': 'Staff', 'gender': 'female', 'text': f'Welcome to {place}, how can I help you today?'},
                {'speaker': 'Guest', 'gender': 'male', 'text': f'Hello, I need the {words[0]} and the {words[1]}, please.'}]}],
            'grammar_point': {'title': 'Can I', 'explanation_vi': 'Dùng "Can I" để xin phép lịch sự.', 'examples': ['Can I see the timetable?']}}


def jresp(route, data, status=200):
    route.fulfill(status=status, content_type='application/json', body=json.dumps(data, ensure_ascii=False))


def route_app(route):
    req = route.request
    path = req.url[len(ORIGIN):].split('?')[0]
    files = {'/webapp/community_lib.js': 'community_lib.js', '/webapp/vip-lesson-core.js': 'vip_lesson_core.js', '/webapp/lesson-view.js': 'lesson_view.js'}
    if path == '/webapp/hoc-homnay':
        html = (WEB / 'hoc_homnay.html').read_text(encoding='utf-8').replace('<head>', '<head>' + I18N_STUB, 1)
        return route.fulfill(status=200, content_type='text/html; charset=utf-8', body=html)
    if path in files:
        return route.fulfill(status=200, content_type='text/javascript', body=(WEB / files[path]).read_text(encoding='utf-8'))
    if path == '/webapp/lesson-view.css':
        return route.fulfill(status=200, content_type='text/css', body=(WEB / 'lesson_view.css').read_text(encoding='utf-8'))
    if path == '/webapp/app.config.json':
        return jresp(route, {'community': {'url': LIB}})
    if path.startswith('/api/community/'):
        body = req.post_data_json if req.method == 'POST' else None
        STATE['py'].append((req.method, path, body))
        if path == '/api/community/items':
            return jresp(route, {'ok': True, 'items': [{'local_ref': 'vip:job_private', 'cloud_sync_status': 'not_eligible', 'last_error': 'private:personal_reference'},
                                                        {'local_ref': 'vip:job_pub', 'cloud_sync_status': 'published', 'cloud_master_id': STATE.get('mid', ''), 'support_lang': 'vi'}]})
        if path == '/api/community/enqueue':
            return jresp(route, {'ok': True, 'eligible': True, 'status': 'sync_pending', 'id': 9})
        return jresp(route, {'ok': True})
    if path.startswith('/api/vip/lesson/library'):
        return jresp(route, {'ok': True, 'items': [], 'total': 0, 'page': 1, 'pages': 1})
    if path == '/api/vip/lesson/config':
        return jresp(route, {'ok': True, 'models': ['gemini-3.5-flash-lite'], 'tts_models': ['gemini-3.8-flash-tts'], 'tts_voices': ['Kore'], 'limits': {}})
    if path == '/favicon.ico':
        return route.fulfill(status=204, body='')
    STATE['missing'].append(path)
    return route.fulfill(status=404, body='{}')


results = []


def check(ok, msg):
    results.append(bool(ok))
    print(('✅ ' if ok else '❌ ') + msg)


def main():
    port = free_port()
    env = dict(os.environ, INSTALL_SALT=secrets.token_hex(16), ADMIN_TOKEN=secrets.token_hex(16))
    srv = subprocess.Popen(['node', '--no-warnings', str(APP / 'tools' / 'community-library-worker' / 'dev_server.mjs'), str(port)], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    base = f'http://127.0.0.1:{port}'
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(base + '/health', timeout=1).read()
                break
            except Exception:
                time.sleep(0.2)
        payload = cl.master_payload('lesson', lesson('At the railway station', 'the railway station', ['platform', 'timetable', 'ticket office', 'waiting room']), 'A2', 'vi')[0]
        req = urllib.request.Request(base + '/v1/library/master/publish', data=json.dumps(payload).encode(), method='POST',
                                     headers={'content-type': 'application/json', 'x-install-id': 'e2e-seed-install-0001'})
        seeded = json.loads(urllib.request.urlopen(req, timeout=10).read())
        check(seeded.get('ok') and seeded.get('master_lesson_id', '').startswith('master_a2_travel_'), f"Worker cục bộ nhận bài mẫu ({seeded.get('master_lesson_id')})")
        mid = seeded.get('master_lesson_id', '')
        STATE['mid'] = mid

        def route_lib(route):
            r = route.request
            target = base + r.url[len(LIB):]
            resp = route.fetch(url=target)
            route.fulfill(response=resp)

        with sync_playwright() as pw:
            b = pw.chromium.launch()
            ctx = b.new_context(viewport={'width': 400, 'height': 860}, bypass_csp=True)
            ctx.add_init_script(BRIDGE)
            ctx.route(re.compile(r'^https://app\.test/.*'), route_app)
            ctx.route(re.compile(r'^https://lib\.e2e\.workers\.dev/.*'), route_lib)
            page = ctx.new_page()
            errs = []
            page.on('console', lambda m: m.type == 'error' and errs.append(m.text[:300]))
            page.on('pageerror', lambda e: errs.append(str(e)[:300]))
            page.goto(ORIGIN + '/webapp/hoc-homnay?tab=community')
            page.wait_for_selector('.cl-tile', timeout=20000)
            tab = page.evaluate("[...document.querySelectorAll('.tab')].map(b => [b.dataset.view, b.classList.contains('active')])")
            check(['community', True] in tab, f'tab Cộng đồng mở bằng ?tab=community ({tab})')
            tile = page.inner_text(f'[data-cl="{mid}"]')
            check('At the railway station' in tile and VI['cl.btn_download'] in tile and page.locator(f'[data-cl="{mid}"] .cl-pill').count() == 0 and page.locator(f'[data-cl="{mid}"] .cl-pills').count() == 0,
                  'thẻ bài: tiêu đề, nút Tải về; chưa có ảnh/audio thì không hiện biểu tượng nào (ẩn cả hàng)')
            check(not page.inner_text('#clNote').strip() and page.locator('[data-f="mine_lang"]').count() == 0, 'luôn chia sẻ: không còn banner hỏi đồng ý, không còn bộ lọc "Có bản dịch"')
            st = page.evaluate("[...new Set([...document.querySelectorAll('.cl-tile .cl-pill')].map(x => x.textContent))]")
            check(not [x for x in st if 'Chưa có bản' in x or 'Bản dịch' in x], f'thẻ bài không còn nhãn bản dịch ({st})')
            if os.environ.get('E2E_SHOT'):
                page.screenshot(path=os.environ['E2E_SHOT'], full_page=True)
            page.fill('#clSearch', 'zzzz không có')
            page.wait_for_function(f"document.getElementById('clMeta').textContent.includes({json.dumps(VI['cl.empty'])})", timeout=10000)
            check(VI['cl.empty'] in page.inner_text('#clMeta'), 'tìm từ không có → "Chưa có bài phù hợp"')
            page.fill('#clSearch', 'railway')
            page.wait_for_selector('.cl-tile', timeout=10000)
            page.click(f'[data-cl="{mid}"] [data-act="download"]')
            page.wait_for_function(f"(document.querySelector('[data-cl=\"{mid}\"]') || {{}}).innerText.includes({json.dumps(VI['cl.btn_downloaded'])})", timeout=20000)
            saved = page.evaluate(f"(async () => {{ const r = await store.getLesson('cl_{mid}_vi'); return r ? [r.lesson.title, r.lesson.community.master_lesson_id, r.lesson.vocabulary.length] : null; }})()")
            check(saved == ['At the railway station', mid, 4], f'Tải về: bài lưu trong IndexedDB dạng cl_{{id}}_vi ({saved})')
            dl = [x for x in STATE['py'] if x[1] == '/api/community/downloaded']
            check(dl and dl[0][2]['master_lesson_id'] == mid and dl[0][2]['locale'] == 'vi', 'Python ghi nhận bài đã tải (downloaded)')
            check(VI['cl.btn_downloaded'] in page.inner_text(f'[data-cl="{mid}"]'), 'nút đổi thành "✓ Đã tải"')
            page.wait_for_timeout(500)
            count = json.loads(urllib.request.urlopen(base + f'/v1/library/master/{mid}', timeout=5).read())
            check((count.get('master') or count).get('downloads') == 1, 'Worker đếm 1 lượt tải')
            page.click(f'[data-cl="{mid}"] [data-act="learn"]')
            page.wait_for_function("!document.getElementById('lessonCard').classList.contains('hide') && document.querySelector('#lessonContent .lv')", timeout=15000)
            reader = page.inner_text('#lessonCard')
            check('At the railway station' in reader and 'Welcome to the railway station' in reader, 'Học ngay: mở bài tải về trong trình đọc bài (bắt đầu ở phần Hội thoại)')
            page.click('#lvBack')
            page.click('.tab[data-view="mine"]')
            page.wait_for_timeout(800)
            mine = page.inner_text('#view-mine')
            check('At the railway station' in mine and VI['cl.downloaded_tag'] in mine, 'Bài học của tôi có bài tải về, gắn nhãn "Từ cộng đồng"')
            page.click('.tab[data-view="community"]')
            page.click(f'[data-cl="{mid}"] [data-act="report"]')
            page.wait_for_function(f"document.getElementById('clMeta').textContent.includes({json.dumps(VI['cl.report_done'])})", timeout=10000)
            check(True, 'báo cáo bài gửi tới Worker')
            page.click('.tab[data-view="mine"]')
            page.evaluate("""(async () => {
              const L = { title: 'Private lesson', level: 'A1', place: 'park', introduction_en: 'x' };
              await store.saveLesson('job_private', L, null); await store.saveLesson('job_old', Object.assign({}, L, { title: 'Old lesson' }), null);
              await renderMine(); })()""")
            page.wait_for_timeout(500)
            page.click('[data-why]')
            check(page.inner_text('#mineMeta') == VI['cl.why_personal'], 'bấm nhãn "Riêng tư ⓘ" → hiện lý do không chia sẻ')
            check(page.locator('[data-offer="job_private"]').inner_text() == VI['cl.recheck'] and page.locator('[data-offer="job_old"]').inner_text() == VI['cl.share_this'],
                  'bài "Riêng tư" có nút Kiểm tra lại; bài tạo trước bản cập nhật có nút Chia sẻ bài này')
            auto = [x for x in STATE['py'] if x[1] == '/api/community/enqueue' and x[2]['local_ref'] == 'vip:job_old']
            check(auto and auto[0][2]['content']['title'] == 'Old lesson' and not [x for x in STATE['py'] if x[1] == '/api/community/enqueue' and x[2]['local_ref'] in ('vip:job_private', 'vip:job_pub')],
                  'mở "Bài học của tôi" → bài cũ chưa chia sẻ tự vào hàng chờ (bài Riêng tư/đã xuất bản không gửi lại)')
            page.click('[data-offer="job_old"]')
            page.wait_for_function(f"document.getElementById('mineMeta').textContent === {json.dumps(VI['cl.status_sync_pending'])}", timeout=8000)
            enq = [x for x in STATE['py'] if x[1] == '/api/community/enqueue']
            check(enq and enq[-1][2]['local_ref'] == 'vip:job_old' and enq[-1][2]['content']['title'] == 'Old lesson', 'Chia sẻ bài cũ → gửi bài vào hàng chờ, báo "Chờ đồng bộ"')
            page.evaluate("""(async () => {
              const c = document.createElement('canvas'); c.width = 320; c.height = 200; const g = c.getContext('2d'); g.fillStyle = '#3a7'; g.fillRect(0, 0, 320, 200); g.fillStyle = '#fff'; g.fillRect(40, 40, 120, 80);
              const img = await new Promise((r) => c.toBlob(r, 'image/png'));
              const n = 24000, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, t) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, t.charCodeAt(i)); };
              w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 24000, true); v.setUint32(28, 48000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
              for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(6000 * Math.sin(i / 15)), true);
              const L = { title: 'At the railway station', level: 'A2', place: 'station', introduction_en: 'x', dialogue: [{ speaker: 'A', text: 'Hello' }] };
              await store.saveLesson('job_pub', L, img);
              await store.saveLessonAudio('job_pub', new Blob([buf], { type: 'audio/wav' }), { audioTimeline: { segments: [{ id: 's1', start_ms: 0, end_ms: 900 }] }, voiceProfile: { male_voice_id: 'Puck' }, ttsModel: 'tts-test', audioDurationMs: 1000, ttsStatus: 'ok' });
              await renderMine(); })()""")
            pushed = None
            for _ in range(40):
                pushed = page.evaluate("(async () => { const r = await store.getAudio('job_pub'); const l = await store.getLesson('job_pub'); return [r && r.communityAudioId || '', (l.lesson.community || {}).own_image || '']; })()")
                if all(pushed):
                    break
                page.wait_for_timeout(500)
            man = json.loads(urllib.request.urlopen(base + f'/v1/library/master/{mid}/manifest?locale=vi', timeout=5).read())
            au = json.loads(urllib.request.urlopen(base + f'/v1/library/vi/lessons/{mid}/audio', timeout=5).read())
            check(man.get('master', {}).get('image_count') == 1 and (man.get('assets') or [{}])[0].get('asset_slot') == 'cover_image', 'bài của người tạo đã xuất bản → ảnh của họ được đưa lên làm ảnh chung (cover_image)')
            check(bool(au.get('audio') or au.get('items')), 'audio bài của người tạo được đưa lên kho audio tiếng Việt')
            fr_ok = page.evaluate("""(async () => { setView('community'); await new Promise(r => setTimeout(r, 300)); document.getElementById('clSearch').value = ''; document.getElementById('clSearch').dispatchEvent(new Event('input')); return true; })()""")
            page.wait_for_function(f"!!document.querySelector('[data-cl=\"{mid}\"] .ico img[src^=\"blob:\"]')", timeout=15000)
            check(fr_ok, 'danh sách Cộng đồng hiện ảnh thật của bài (thu nhỏ) thay cho biểu tượng')
            check(not errs, 'không có lỗi console' + (': ' + ' | '.join(errs[:3]) if errs else ''))
            check(not [p for p in STATE['missing'] if not p.endswith(('.css', '.png', '.svg', '.woff2'))], f"không thiếu route ({STATE['missing'][:5]})")
            b.close()
    finally:
        srv.terminate()
        try:
            srv.wait(timeout=5)
        except Exception:
            srv.kill()
    print(f'\n{sum(results)} passed, {len(results) - sum(results)} failed')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
