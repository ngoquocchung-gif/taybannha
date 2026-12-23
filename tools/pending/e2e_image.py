#!/usr/bin/env python3
import base64
import io
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
import e2e_lesson
from playwright.sync_api import sync_playwright
from PIL import Image

GOOD_TOKEN, ACCOUNT = 'cf-test-token-OK-1234567890', 'acc0123456789abcdef0123456789ab'


def png_b64():
    im = Image.new('RGB', (512, 512), (240, 200, 120))
    for x in range(120, 390):
        for y in range(160, 400):
            if (x - 255) ** 2 + (y - 280) ** 2 < 120 ** 2:
                im.putpixel((x, y), (210, 30, 40))
    buf = io.BytesIO(); im.save(buf, 'PNG')
    return base64.b64encode(buf.getvalue()).decode()


MOCK = """
(() => {
  const IMG = '%s', GOOD = '%s', ACC = '%s';
  window.__cfCalls = [];
  const CapacitorHttp = {
    async request(o) {
      const h = Object.fromEntries(Object.entries(o.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
      // Mã Java của Capacitor: setRequestBody() trả về ngay nếu không có Content-Type → thân rỗng
      const ct = h['content-type'] || '';
      const fields = ct && o.dataType === 'formData' && ct.startsWith('multipart/form-data') ? Object.fromEntries((o.data || []).map((e) => [e.key, e.value])) : {};
      window.__cfCalls.push({ url: o.url, ct, fields: Object.keys(fields) });
      await new Promise((r) => setTimeout(r, 300));
      if (!/api\\.cloudflare\\.com\\/client\\/v4\\/accounts\\/([^/]+)\\/ai\\/run\\//.test(o.url)) return { status: 404, data: 'not mocked' };
      const acc = o.url.match(/accounts\\/([^/]+)\\//)[1];
      if (h.authorization !== 'Bearer ' + GOOD) return { status: 401, data: { success: false, errors: [{ code: 10000, message: 'Authentication error' }] } };
      if (acc !== ACC) return { status: 404, data: { success: false, errors: [{ code: 7003, message: 'Could not route to /accounts/' + acc + '/ai/run, perhaps your object identifier is invalid?' }] } };
      if (!fields.prompt) return { status: 400, data: { success: false, errors: [{ code: 5006, message: "Error: required properties at '/' are 'prompt'" }] } };
      return { status: 200, data: { success: true, result: { image: IMG } } };
    },
  };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { CapacitorHttp } };
})();
"""


def main():
    e2e.PORT = 8772
    e2e.serve()
    results = []

    def check(name, ok, detail=''):
        results.append(ok); print(('✅' if ok else '❌'), name, detail)

    with sync_playwright() as pw:
        b, ctx = e2e_lesson.open_app(pw, init_script=MOCK % (png_b64(), GOOD_TOKEN, ACCOUNT))
        page = ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=10000)
        page.fill('#oName', 'Chung'); page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef'); page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000); page.wait_for_timeout(1500)

        def test(tok, acc):
            page.click('#tabbar [data-view=settings]'); page.wait_for_timeout(400)
            page.fill('#fCfTok', tok); page.fill('#fCfAcc', acc)
            page.click('#fCfTest')
            page.wait_for_selector('#fCfRes .cfres', timeout=60000)
            return page.inner_text('#fCfRes')

        t = test('wrong-token-xxxxxxxx', ACCOUNT)
        check('Token sai → báo rõ "Token sai hoặc thiếu quyền"', 'Token sai' in t, t[:90])
        t = test(GOOD_TOKEN, 'wrongaccount000')
        check('Account ID sai → báo rõ', 'Account ID không đúng' in t, t[:90])
        t = test(GOOD_TOKEN, ACCOUNT)
        calls = page.evaluate('window.__cfCalls')
        check('Yêu cầu gửi Cloudflare có Content-Type multipart và đủ trường prompt/width/height/seed',
              all(c['ct'].startswith('multipart/form-data') for c in calls) and set(calls[-1]['fields']) >= {'prompt', 'width', 'height', 'seed'}, str(calls[-1]))
        check('Nút "Thử tạo ảnh" tạo được ảnh và hiện ảnh thu nhỏ', '✅' in t and page.locator('#fCfRes img.cfimg').count() == 1, t[:80])
        page.screenshot(path=str(e2e.SHOTS / 'image_test_settings.png'))

        fr = e2e_lesson.create_lesson(page)
        st = fr.inner_text('#status')
        for _ in range(20):
            if fr.query_selector('#lessonContent img#lvHeroImg:not([hidden])'):
                break
            page.wait_for_timeout(1000)
        has_img = fr.evaluate("(() => { const i = document.querySelector('#lessonContent img#lvHeroImg:not([hidden])'); return !!(i && i.complete && i.naturalWidth >= 256); })()")
        page.screenshot(path=str(e2e.SHOTS / 'image_test_lesson.png'))
        check('Tạo bài mới có ảnh minh họa (tạo trên máy, lưu và hiển thị)', has_img, st[:120].replace('\n', ' '))
        check('Không có lỗi JavaScript', not errs, '; '.join(errs)[:200])
        b.close()
    print(f'\n{sum(results)}/{len(results)} passed')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
