#!/usr/bin/env python3
import base64
import io
import json
import re
import sys
import tempfile
import wave

from playwright.sync_api import sync_playwright

import e2e_vozneli as base
from e2e_skills import SkillRun
from e2e_vozneli import APP, Run, serve

SHELL = (APP / 'src/app.js').read_text(encoding='utf-8')
ROUTES = re.findall(r"\[/\^\\/webapp\\/([\w-]+).*?'([a-z_]+)'\],\n", SHELL)
PAGES = [(page, feature) for page, feature in ROUTES if (base.WWW / 'webapp' / f'{page}.html').exists()]
HELD = """(() => {
  let store; window.__saved = [];
  Object.defineProperty(window, 'AppPersist', { configurable: true, get: () => store, set(v) {
    store = Object.assign({}, v, { available: () => true, ready: () => window.__armed === true, arm() { window.__armed = true; }, due: () => true, saveKeys: async () => true, loadKeys: async () => null,
      loadContent: async () => { const raw = localStorage.getItem('__pack'); if (!raw) return null; const bin = atob(raw); return Uint8Array.from(bin, (c) => c.charCodeAt(0)); },
      saveContent: async (bytes) => { window.__saved.push(bytes.length); return { ok: true }; } });
  } });
})();"""


def silence():
    out = io.BytesIO()
    with wave.open(out, 'wb') as f:
        f.setnchannels(1), f.setsampwidth(2), f.setframerate(16000)
        f.writeframes(b'\0\0' * 16000)
    return base64.b64encode(out.getvalue()).decode()


def wrong_lesson(run):
    f = run.go('/webapp/leccion', 'leccion.html')
    f.evaluate("""() => { const V = window.LessonVoice, real = V.find; V.find = async (L, s) => { if (L.lessonId !== 'es-a1-cafe-001') return real(L, s); await new Promise((r) => setTimeout(r, 900));
      return { state: 'ready', blob: new Blob(['x'], { type: 'audio/wav' }), durationMs: 1000, timeline: null }; }; }""")
    f.evaluate("""() => { document.querySelector('[data-id="es-a1-cafe-001"]').click(); document.querySelector('[data-id="es-a1-direcciones-001"]').click(); }""")
    f.wait_for_timeout(1600)
    url, player, title = f.evaluate("[location.search, document.querySelectorAll('[data-play]').length, document.getElementById('view').textContent]")
    run.check('Chạm hai bài liền nhau: mở đúng bài sau, không lấy giọng của bài trước', 'direcciones' in url and player == 0, (url, player, title[:80]))
    run.close_app()


def wrong_sentence(run):
    f = run.skill('speaking')
    f.wait_for_timeout(500)
    played = f.evaluate("""async () => {
      const played = [], asked = [], wait = (ms) => new Promise((r) => setTimeout(r, ms)), first = '¿Dónde está la estación de tren?', second = 'Quiero un café con leche, por favor.';
      window.Audio = class { constructor(u) { this.u = u; } play() { played.push(this.u); this.on = true; return Promise.resolve(); } pause() { this.on = false; } };
      PX.b64ToUrl = (b64) => b64;
      PX.api = async (m, p, b) => { asked.push(b.text); await wait(b.text === first ? 500 : 60); return { audio_data: b.text }; };
      PX.say(first); PX.say(second); await wait(900);
      return { played, second, asked: asked.length };
    }""")
    run.check('Chạm hai câu liền nhau: chỉ câu sau được phát', played['played'] == [played['second']], played)
    run.close_app()


def late_answer(run):
    f = run.skill('listening')
    f.wait_for_selector('#go')
    f.evaluate("""(audio) => { const q = (n) => ({ question: '¿Qué compra ' + n + '?', options: ['Uno', 'Dos', 'Tres', 'Cuatro'] }); let round = 0; const real = PX.api;
      PX.api = async (m, p, b) => {
        if (p.endsWith('/listening/new')) { round++; return { attempt_id: round, level: 'A1', title: 'Bài ' + round, topic: '', questions: [q(round + 'a'), q(round + 'b')], audio_data: audio, mime: 'audio/wav' }; }
        if (p.endsWith('/listening/answer')) { await new Promise((r) => setTimeout(r, 900)); return { right: 'B', correct: true, explanation: 'CŨ', next_index: 1 }; }
        return real(m, p, b); }; }""", silence())
    for _ in range(2):
        f.click('#go')
        f.click('#ans')
        if _ == 0:
            f.click('.px-opt >> nth=1')
            f.wait_for_timeout(80)
            run.page.evaluate('__appHardwareBack()')
            f.wait_for_selector('#go')
    f.wait_for_timeout(1300)
    text = f.inner_text('#exView')
    run.check('Kết quả chấm về muộn không ghi vào bài nghe đang mở', 'CŨ' not in text and '0 ✓' in text and f.is_hidden('#nextBar') and 'lỗi' not in f.evaluate("(document.getElementById('exToast') || {}).textContent || ''").lower(), text[:300])
    f.click('.px-opt >> nth=1')
    f.wait_for_timeout(1200)
    run.check('Bài nghe đang mở vẫn chấm bình thường', f.is_visible('#nextBar') and 'CŨ' in f.inner_text('#exView'))
    run.close_app()


def region_switch(run):
    p = run.page
    f = run.go('/webapp/comunidad', 'comunidad.html')
    f.evaluate("""() => { const C = window.CommunityLib; window.__regions = []; C.state = () => ({ enabled: true, consent: false });
      C.call = async (name, o) => { window.__regions.push(o.region); await new Promise((r) => setTimeout(r, o.region === 'es-MX' ? 900 : 100)); return { ok: true, items: [{ id: o.region, title: 'Clase ' + o.region, cefr: 'A1', has_texts: true }] }; }; }""")
    p.evaluate("AppI18n.setSupport('en')")
    f.wait_for_timeout(100)
    p.evaluate("AppI18n.setTargetLocale('es-ES')")
    f.wait_for_timeout(1500)
    text, regions = f.inner_text('#rows'), f.evaluate('__regions')
    run.check('Đổi vùng giữa lúc tải: danh sách theo vùng mới, phản hồi cũ bị bỏ', regions == ['es-MX', 'es-ES'] and 'es-ES' in text and 'es-MX' not in text, (regions, text))
    p.evaluate("AppI18n.setTargetLocale('es-MX')")
    p.evaluate("AppI18n.setSupport('vi')")
    p.wait_for_timeout(300)
    run.close_app()


def hidden_pages(run):
    p, bad = run.page, []
    for page, feature in PAGES:
        p.evaluate('(f) => { AppProduct.features[f] = false; }', feature)
        for link in (f'/webapp/{page}', f'/webapp/{page}.html?x=1#/a', f'{base.BASE}webapp/{page}.html', f'webapp/../webapp/{page}.html'):
            p.evaluate('(u) => AppHost.openWebApp(u)', link)
            p.wait_for_timeout(60)
            if not p.evaluate("document.getElementById('webapp').hidden"):
                bad.append(link)
                run.close_app()
        p.evaluate('(f) => { AppProduct.features[f] = true; }', feature)
    run.check(f'{len(PAGES)} trang: tắt tính năng thì link không mở được', len(PAGES) >= 15 and not bad, bad[:6])
    f = run.go('/webapp/grammar', 'grammar.html')
    p.evaluate('() => { AppProduct.features.quiz = false; }')
    f.evaluate("location.href = 'quiz.html'")
    p.wait_for_timeout(900)
    run.check('Đổi địa chỉ từ trang đang mở: trang bị ẩn đóng lại', p.evaluate("document.getElementById('webapp').hidden"))
    p.evaluate('() => { AppProduct.features.quiz = true; }')


def keep_typing(run):
    p = run.page
    p.evaluate('AppPro.tryPro(true)')
    saved = run.api('POST', '/api/career/attempt', {'attempt_id': 'audit:1', 'lesson_id': 'work-hotel-checkin', 'item_id': LESSON_ITEM, 'source': 'lesson', 'answer': 'no', 'ok': False, 'code': '', 'fix': '', 'marks': None})
    if not saved.get('saved'):
        raise RuntimeError(str(saved))
    f = run.go('/webapp/trabajo?mode=review', 'trabajo.html')
    f.wait_for_selector('#slot .vz-card')
    typed = f.locator('#slot .vz-input')
    if typed.count():
        typed.fill('Su habitación')
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    p.wait_for_timeout(900)
    run.check('Rời app rồi quay lại khi đang ôn cho công việc: câu đang gõ còn nguyên', typed.count() == 1 and typed.input_value() == 'Su habitación', f.inner_text('#view')[:200])
    run.close_app()
    p.evaluate('AppPro.tryPro(false)')


def call_gate(run):
    run.page.evaluate('() => { AppPro.tryPro(false); window.__ADS_SIM__ = true; }')
    f = run.go('/webapp/grammar', 'grammar.html')
    codes = f.evaluate("""async () => { const post = (u) => fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.status);
      return [await post('/api/vip/translator/start'), await post('/api/vip/translator/%73tart'), await post('/api//vip/teacher/live/setup'), await post('/api/vip/teacher/live/setup/')]; }""")
    run.check('Cửa vào cuộc gọi không vòng qua được bằng cách viết khác địa chỉ', all(c in (403, 404) for c in codes), codes)
    run.close_app()


def honest_backup(run):
    p = run.page
    p.evaluate("() => { window.__realDump = EatBackup.dumpDb; EatBackup.dumpDb = async (n, o) => { if (n === 'vozneli_lesson_files') throw new Error('blocked'); return window.__realDump(n, o); }; }")
    p.evaluate("document.querySelector('#tabbar [data-view=settings]').click()")
    p.wait_for_timeout(500)
    got = []
    p.on('download', lambda d: got.append(d.suggested_filename))
    p.evaluate("document.getElementById('fExport').click()")
    p.wait_for_selector('#bkFull')
    p.click('#bkFull')
    p.wait_for_timeout(2500)
    run.check('Không đọc được kho bài: báo chưa xuất được, không tạo tệp thiếu bài', not got and 'Không xuất được' in p.inner_text('#toast'), (got, p.inner_text('#toast')))
    p.evaluate('() => { EatBackup.dumpDb = window.__realDump; }')
    asked = []
    p.once('dialog', lambda d: (asked.append(d.message), d.dismiss()))
    pack = p.evaluate("(async () => { const z = await EatBackup.pack({ db: null, idb: [], localStorage: { vz_name: '\"An\"' } }); let s = ''; z.forEach((b) => { s += String.fromCharCode(b); }); return btoa(s); })()")
    p.set_input_files('#fFile', {'name': 'a.vozbackup', 'mimeType': 'application/zip', 'buffer': base64.b64decode(pack)})
    p.wait_for_timeout(1200)
    run.check('Trước khi khôi phục nói rõ dữ liệu hiện tại bị thay thế', len(asked) == 1 and 'gộp' not in asked[0] and 'thay' in asked[0], asked)
    return pack


def kept_copy(pw, results, pack):
    with tempfile.TemporaryDirectory() as tmp:
        ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 390, 'height': 800}, locale='vi-VN', service_workers='block')
        run = Run(ctx)
        ctx.add_init_script(HELD + "if (!localStorage.getItem('__pack')) localStorage.setItem('__pack', btoa('PK hỏng'.normalize('NFD').replace(/[^ -~]/g, '')));")
        p = run.open()
        run.until("document.getElementById('boot').hidden && !document.getElementById('sheet').hidden", timeout=120000)
        text = p.inner_text('#sheetCard')
        run.shot('audit-held')
        run.check('Cài lại mà bản tự lưu không đọc được: báo rõ và cho chọn', p.locator('[data-dlg]').count() == 3, text[:200])
        if p.locator('[data-dlg]').count() == 3:
            p.click('[data-dlg="1"]')
        p.wait_for_selector('#oSkip')
        p.click('#oSkip')
        p.wait_for_timeout(800)
        p.evaluate("() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); }")
        p.wait_for_timeout(2500)
        run.check('Chưa khôi phục được thì bản tự lưu cũ không bị ghi đè', p.evaluate('__saved.length') == 0, p.evaluate('__saved'))
        p.evaluate("(x) => localStorage.setItem('__pack', x)", pack)
        p.reload()
        try:
            run.until("document.getElementById('boot').hidden && !document.getElementById('sheet').hidden", timeout=60000)
            p.click('[data-dlg="0"]')
            p.wait_for_timeout(4500)
            run.until("document.getElementById('boot').hidden", timeout=60000)
        except TimeoutError:
            pass
        run.check('Thử lại thành công: dữ liệu cũ về đủ, không hỏi nữa', p.evaluate("localStorage.getItem('vz_name')") == '"An"' and p.locator('[data-dlg]').count() == 0, p.inner_text('body')[:200])
        run.check('Khôi phục tự động: không có lỗi JavaScript', not run.errors, run.errors[:4])
        results += run.results
        ctx.close()


LESSON_ITEM = next(a['item'] for a in json.loads((APP / 'bot/content/es/career.json').read_text(encoding='utf-8'))['lessons']['work-hotel-checkin']['activities'] if a['type'] == 'open')


def main():
    srv = serve()
    results = []
    with sync_playwright() as pw:
        with tempfile.TemporaryDirectory() as tmp:
            ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 390, 'height': 800}, locale='vi-VN', service_workers='block', accept_downloads=True)
            run = SkillRun(ctx)
            run.open()
            run.ready()
            run.page.click('#oSkip')
            run.page.wait_for_timeout(1000)
            for step in (wrong_lesson, wrong_sentence, late_answer, region_switch, hidden_pages, keep_typing, call_gate):
                try:
                    step(run)
                except Exception as e:
                    run.check(f'{step.__name__} chạy hết', False, str(e)[:400])
                    run.close_app()
            run.check('Không có lỗi JavaScript', not run.errors, run.errors[:4])
            pack = honest_backup(run)
            results += run.results
            ctx.close()
        kept_copy(pw, results, pack)
    srv.shutdown()
    print(f'E2E rà soát tám rủi ro: {sum(results)}/{len(results)} đạt')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
