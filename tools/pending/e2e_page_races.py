#!/usr/bin/env python3
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
import e2e_teacher_tools as tools
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8798
SLOW_MIC = """() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  window.__tracks = [];
  navigator.mediaDevices.getUserMedia = async (c) => { await new Promise((r) => setTimeout(r, 900)); const s = await real(c); window.__tracks.push(...s.getTracks()); return s; };
}"""
LIVE = "window.__tracks.filter((t) => t.readyState === 'live').length"
BROKEN_ROW = """async () => {
  await store.saveLesson('job_broken', { title: 'Broken cover', level: 'A1' }, { ok: false, error: 'network_error' });
  await store.saveLesson('job_good', { title: 'Good lesson', level: 'A1' }, null);
  await renderMine();
  return document.getElementById('lessonLibrary').innerText;
}"""
FAILED_DOWNLOAD = """async () => {
  const saved = [];
  AppWebView.community.call = async (name) => name === 'lesson'
    ? { ok: true, content: { title: 'Cloud', level: 'A1' }, manifest: { master: { title: 'Cloud', cefr: 'A1', content_version: 1, asset_manifest_version: 1, content_type: 'lesson' }, assets: [{ asset_slot: 'cover_image', url: 'x' }], audio: [{ audio_id: 'a1', url: 'y' }] } }
    : name === 'blob' ? { ok: false, error: 'network_error' }
    : name === 'search' ? { ok: true, items: [{ master_lesson_id: 'master_abc_1', title: 'Cloud', cefr: 'A1', content_type: 'lesson', content_version: 1, asset_manifest_version: 1 }], next_cursor: null } : { ok: true };
  setView('community'); await Comm.reload();
  let btn = null; for (let i = 0; i < 40 && !btn; i++) { await new Promise((r) => setTimeout(r, 100)); btn = document.querySelector('#clGrid [data-act="download"]'); } btn.click();
  for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 100)); const rows = (await store.allLessons()).filter((r) => r.jobId.startsWith('cl_')); if (rows.length) { saved.push(rows[0].imageBlob, !!(await store.getAudio(rows[0].jobId))); break; } }
  return saved;
}"""


def main():
    e2e.serve()
    results = []

    def check(name, ok, detail=''):
        results.append(bool(ok))
        print(('✅ ' if ok else '❌ ') + name, '' if ok else str(detail)[:300])

    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, permissions=['microphone'])
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)[:300]))
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName')
        page.fill('#oName', 'Chung')
        page.evaluate("(k) => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef')
        page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        page.evaluate('AppPro.devGrant(1)')

        page.evaluate(SLOW_MIC)
        page.evaluate("AppNav.show('chat')")
        tap = "document.getElementById('btnMic').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))"
        page.evaluate(tap)
        page.evaluate(tap)
        page.wait_for_selector('#recBar:not([hidden])', timeout=8000)
        page.wait_for_timeout(1200)
        check('Trò chuyện: chạm micro hai lần vẫn chỉ mở một micro', page.evaluate(LIVE) == 1, page.evaluate(LIVE))
        page.evaluate("document.getElementById('recCancel').click()")
        page.wait_for_timeout(500)
        page.evaluate("document.getElementById('btnMic').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))")
        page.wait_for_timeout(400)
        page.evaluate(tap)
        page.wait_for_timeout(1500)
        check('Trò chuyện: giữ nút rồi thả khi micro chưa mở xong → không ghi âm ngầm', page.evaluate(LIVE) == 0 and page.evaluate("document.getElementById('recBar').hidden"), page.evaluate(LIVE))

        page.evaluate("AppHost.openWebApp('/webapp/quiz')")
        fr = tools.frame(page, 'quiz')
        fr.wait_for_selector('.px-mode', timeout=20000)
        colors = fr.evaluate("[...document.querySelectorAll('.px-mode')].map((x) => x.style.getPropertyValue('--mk'))")
        check('Trắc nghiệm: bốn ô chủ đề có màu riêng', len(set(colors)) == 4 and all(c.startswith('var(--k-') for c in colors), colors)
        page.click('#waClose')
        page.wait_for_timeout(400)

        page.evaluate("AppHost.openWebApp('/webapp/speaking')")
        fr = tools.frame(page, 'speaking')
        fr.wait_for_selector('[data-start], .px-mode, .px-link', timeout=20000)
        fr.evaluate(SLOW_MIC)
        open_task = "PX.libOpen = async () => ({ kind: 'task', session_id: 1, level: 'A1', plan: { prep: 40, min: 10, max: 30 }, challenge: { title: 'T', prompt_en: 'Talk', prompt_vi: '' } })"
        fr.evaluate(open_task)
        fr.evaluate("""() => { const orig = PX.libBind; PX.libBind = (root, items, h) => { window.__open = h.actions({ id: 1, kind: 'task', state: 'done', tries: 1, review_id: 1 }).filter(Boolean)[0]; return orig(root, items, h); }; window.dispatchEvent(new Event('app-lang')); }""")
        fr.wait_for_function('!!window.__open', timeout=15000)
        fr.evaluate("window.__open.run({ id: 1, kind: 'task' })")
        fr.wait_for_selector('#mic', timeout=15000)
        fr.evaluate("() => { document.getElementById('mic').click(); document.getElementById('mic').click(); }")
        fr.wait_for_selector('#recDone', timeout=8000)
        page.wait_for_timeout(1200)
        check('Luyện nói: chạm micro hai lần vẫn chỉ mở một micro', fr.evaluate(LIVE) == 1, fr.evaluate(LIVE))
        fr.click('#recCancel')
        page.wait_for_timeout(300)
        fr.click('#mic')
        fr.click('#exBack')
        page.wait_for_timeout(1800)
        check('Luyện nói: bấm Quay lại khi đang xin quyền → micro không bật ngầm', fr.evaluate(LIVE) == 0 and not fr.evaluate("!!document.getElementById('recDone')"), fr.evaluate(LIVE))
        page.click('#waClose')
        page.wait_for_timeout(400)

        page.evaluate("AppHost.openWebApp('/webapp/voice')")
        fr = tools.frame(page, 'voice')
        fr.evaluate(SLOW_MIC)
        left = fr.evaluate("""async () => {
          const c = new LiveTeacherClient({ getKeys: () => ['k'.repeat(30)] });
          c.api = async () => ({ session_id: 0, setup: { model: 'models/x' }, model: 'x' });
          const run = c.start().catch(() => {});
          await new Promise((r) => setTimeout(r, 300)); c.stop('user'); await run; await new Promise((r) => setTimeout(r, 900));
          return window.__tracks.map((t) => t.readyState);
        }""")
        check('Gọi giáo viên: hủy khi micro đang mở → micro được tắt', left == ['ended'], left)
        page.click('#waClose')
        page.wait_for_timeout(400)

        page.evaluate("AppHost.openWebApp('/webapp/hoc-homnay')")
        fr = tools.frame(page, 'hoc')
        fr.wait_for_selector('.tab.active', timeout=20000)
        text = fr.evaluate(BROKEN_ROW)
        check('Bài học của tôi: một ảnh bìa hỏng không làm mất cả danh sách', 'Broken cover' in text and 'Good lesson' in text, text)
        saved = fr.evaluate(FAILED_DOWNLOAD)
        check('Cộng đồng: tải ảnh/audio lỗi mạng → không lưu dữ liệu hỏng vào máy', saved == [None, False], saved)
        check('Không có lỗi JavaScript', not errors, errors)
        b.close()
    print(f'\n{sum(results)}/{len(results)} kiểm tra đạt')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
