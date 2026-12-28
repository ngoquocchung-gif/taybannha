#!/usr/bin/env python3
import json
import sys
import tempfile
import time

from playwright.sync_api import sync_playwright

from e2e_skills import CORS, SkillRun
from e2e_vozneli import OVERFLOW, RAW, serve

KEY = 'AIzaLIVE_ONLY_000000000000'
SOCKET = r"""
(() => {
  const Real = window.WebSocket; window.__ws = []; window.__sent = [];
  window.WebSocket = class extends EventTarget {
    constructor(url) {
      super();
      if (!/generativelanguage/.test(url)) return new Real(url);
      this.url = url; this.readyState = 0; this.binaryType = ''; window.__ws.push(this);
      setTimeout(() => { if (localStorage.getItem('__netoff')) { this.end(1006); return; } this.readyState = 1; this.fire('open', {}); }, 20);
    }
    fire(type, ev) { const e = Object.assign(new Event(type), ev); if (this['on' + type]) this['on' + type](e); this.dispatchEvent(e); }
    send(x) { const m = JSON.parse(x); if (m.realtimeInput) { window.__audio = (window.__audio || 0) + 1; return; } window.__sent.push(m); if (m.setup) this.to = /targetLanguageCode":"([\w-]+)/.exec(x)?.[1]; if (m.setup) setTimeout(() => this.say({ setupComplete: {} }), 20); }
    say(m) { if (this.readyState === 1) this.fire('message', { data: JSON.stringify(m) }); }
    end(code) { if (this.readyState === 3) return; this.readyState = 3; setTimeout(() => this.fire('close', { code, reason: '' }), 0); }
    close() { this.readyState = 3; }
  };
  window.WebSocket.OPEN = 1;
})();
"""


MODELS = [{'name': 'models/gemini-3.8-live', 'supportedGenerationMethods': ['bidiGenerateContent'], 'inputTokenLimit': 131072, 'outputTokenLimit': 8192},
          {'name': 'models/gemini-3.8-live-translate', 'supportedGenerationMethods': ['bidiGenerateContent'], 'inputTokenLimit': 131072, 'outputTokenLimit': 8192},
          {'name': 'models/gemini-3.5-flash-lite', 'supportedGenerationMethods': ['generateContent'], 'inputTokenLimit': 1048576, 'outputTokenLimit': 65536}]


class LiveRun(SkillRun):
    def route(self, route):
        if route.request.method == 'GET' and '/v1beta/models?' in route.request.url:
            return route.fulfill(headers=CORS, json={'models': MODELS})
        if route.request.method == 'GET' and '/v1beta/models/' in route.request.url:
            found = [m for m in MODELS if m['name'].split('/')[1] in route.request.url]
            return route.fulfill(status=200 if found else 404, headers=CORS, json=found[-1] if found else {'error': {'message': 'not found'}})
        return super().route(route)

    def turn(self, f, user, teacher):
        f.evaluate("([u, t]) => __ws.at(-1).say({ serverContent: { inputTranscription: { text: u }, outputTranscription: { text: t }, turnComplete: true } })", [user, teacher])
        f.wait_for_timeout(150)

    def mic(self):
        return self.page.evaluate("(window.__tracks || []).some((x) => x.readyState === 'live')")


def teacher(run):
    p = run.page
    f = run.go('/webapp/profesor', 'profesor.html')
    text = f.inner_text('#view')
    run.check('Có câu không giới hạn số cuộc gọi và 4 phút', 'Không giới hạn số cuộc gọi nói chuyện với giáo viên.' in text and 'tối đa 4 phút' in text)
    run.shot('lv-1-home')
    f.click('[data-a=who]')
    f.click('[data-who=leo]')
    f.click('[data-voice=Puck]')
    f.click('[data-a=home]')
    run.check('Đổi giáo viên và giọng', 'Thầy Leo' in f.inner_text('.vz-teacher') and 'Puck' in f.inner_text('.vz-teacher'))
    f.click('[data-kind=role]')
    f.click('[data-topic=cafe]')
    run.shot('lv-2-detail')
    run.check('Chủ đề có câu mẫu đúng vùng và hội thoại', 'leche de soya' in f.inner_text('#view') and f.locator('.vz-chat .vz-bub').count() == 6)
    f.click('[data-a=call]')
    f.wait_for_timeout(200)
    run.check('Chưa có key: nói rõ, không mở micro', 'chìa khóa AI' in f.inner_text('#view') and not run.mic() and f.evaluate('__ws.length') == 0)
    p.evaluate("(k) => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", KEY)
    p.close()
    run.open()
    run.ready()
    p = run.page
    f = run.go('/webapp/profesor', 'profesor.html')
    f.click('[data-topic=cafe]')
    f.click('[data-a=call]')
    f.wait_for_timeout(200)
    run.check('Hỏi có lưu hay không trước cuộc gọi đầu', f.locator('[data-save]').count() == 2 and f.evaluate('__ws.length') == 0)
    run.shot('lv-3-ask')
    f.click('[data-save="1"]')
    run.wait(f, "!!document.querySelector('#mute') && !document.querySelector('#mute').disabled")
    setup = f.evaluate("JSON.stringify(__sent.find((m) => m.setup))")
    run.check('Giáo viên nhận đúng vai, vùng, giọng', 'Spanish (Mexico)' in setup and 'the waiter in a small caf' in setup and 'Puck' in setup and 'Leo' in setup)
    run.turn(f, 'Quiero una café.', 'Café đi với un hay una nhỉ?')
    run.turn(f, 'Quiero un café.', 'Eso es. ¿Algo más?')
    f.wait_for_timeout(1200)
    run.check('Lời hai bên hiện ra, đồng hồ đếm lùi', f.locator('#chat .vz-bub').count() == 4 and f.inner_text('#clock').startswith('3:5'), f.inner_text('#clock'))
    run.shot('lv-4-call')
    f.click('#hint')
    run.check('Nút gợi ý xin đúng một gợi ý', f.evaluate("__sent.filter((m) => !m.setup && /APP. HINT/.test(JSON.stringify(m))).length") == 1)
    f.click('#mute')
    run.check('Tắt micro', 'Micro đang tắt' in f.inner_text('#status'))
    f.click('#mute')
    p.evaluate("localStorage.setItem('__netoff', '1')")
    f.evaluate('__ws.at(-1).end(1006)')
    run.wait(f, "!!document.querySelector('[data-a=redial]')")
    run.check('Mất kết nối: micro tắt, còn thời gian, có nút nối lại', not run.mic() and 'Còn 3:' in f.inner_text('#status') and f.locator('#chat .vz-bub').count() == 4, f.inner_text('#view')[:200])
    run.shot('lv-5-dropped')
    p.evaluate("localStorage.removeItem('__netoff')")
    f.click('[data-a=redial]')
    run.wait(f, "!!document.querySelector('#mute') && !document.querySelector('#mute').disabled")
    run.check('Nối lại cùng cuộc gọi, không về 4:00', f.inner_text('#clock') < '4:00' and run.mic(), f.inner_text('#clock'))
    f.click('[data-a=hangup]')
    f.wait_for_timeout(300)
    f.evaluate("__ws.at(-1).say({ toolCall: { functionCalls: [{ id: 'c1', name: 'complete_learning_session', args: { topics_discussed: ['Gọi đồ uống'], skills_practiced: ['speaking_fluency'], did_well: 'Gọi đồ rất lịch sự', important_errors: ['una café → un café'], remaining_weaknesses: 'un và una', recommended_next_objective: 'Hỏi giá', learner_asked_to_stop: true } }] } })")
    f.wait_for_timeout(1200)
    f.evaluate("__ws.at(-1).say({ serverContent: { outputTranscription: { text: '¡Hasta luego!' }, turnComplete: true } })")
    run.wait(f, "!!document.querySelector('[data-a=home]') && /Gọi đồ rất lịch sự/.test(document.body.innerText)", 20)
    run.check('Kết thúc: có tóm tắt, micro tắt hẳn', 'Hỏi giá' in f.inner_text('#view') and not run.mic() and 'Đã lưu để ôn lại' in f.inner_text('#view'), f.inner_text('#view')[:300])
    run.shot('lv-6-summary')
    f.click('[data-a=home]')
    f.uncheck('[data-a=save]')
    f.click('[data-a=free]')
    run.wait(f, "!!document.querySelector('#mute') && !document.querySelector('#mute').disabled")
    last = f.evaluate("JSON.stringify(__sent.filter((m) => m.setup).at(-1))")
    run.check('Không lưu: giáo viên không có công cụ ghi nhớ', 'log_mistake' not in last and 'chose NOT to save' in last)
    f.evaluate("document.querySelector('[data-a=hangup]').click(); document.querySelector('[data-a=hangup]')?.click()")
    f.wait_for_timeout(400)
    run.check('Ngắt ngay: micro tắt', not run.mic() and 'không được lưu' in f.inner_text('#view') or 'Chưa gọi được' not in f.inner_text('#view'))
    f.click('[data-a=home]')
    f.click('[data-a=lesson]')
    run.wait(f, "!!document.querySelector('#mute') && !document.querySelector('#mute').disabled")
    p.evaluate('__appHardwareBack()')
    p.wait_for_timeout(500)
    run.check('Bấm Back giữa cuộc gọi: hỏi trước khi thoát', p.locator('#sheet').is_visible() and 'Kết thúc cuộc gọi' in p.inner_text('#sheet') and run.mic())
    run.shot('lv-7-leave')
    p.locator('#sheet button').last.click()
    p.wait_for_timeout(500)
    run.check('Thoát giữa cuộc gọi: micro không chạy nền', not run.mic() and f.locator('[data-topic]').count() > 5, p.inner_text('#sheet'))
    run.close_app()


def interpreter(run):
    p = run.page
    f = run.go('/webapp/interprete', 'interprete.html')
    text = f.inner_text('#view')
    run.check('Mặc định: tiếng Việt và tiếng Tây Ban Nha theo vùng, 4 phút, không giới hạn', f.input_value('#lang') == 'vi' and 'Tiếng Tây Ban Nha (Mexico)' in text and 'tối đa 4 phút' in text and 'Không giới hạn' in text, text[-600:])
    run.check('Mặc định không lưu lịch sử', not f.is_checked('[data-a=save]'))
    run.shot('in-1-home')
    f.check('[data-a=save]')
    seen = f.evaluate('__ws.length')
    f.click('[data-a=start]')
    run.wait(f, "!!document.querySelector('#mic') && !document.querySelector('#mic').disabled")
    say = """([to, src, lang, dst]) => { const pcm = new Uint8Array(24000); const v = new DataView(pcm.buffer); for (let i = 0; i < 12000; i++) v.setInt16(i * 2, i % 2 ? 6000 : -6000, true);
      const ws = __ws.filter((w) => w.readyState === 1 && w.to === to).at(-1); ws.say({ serverContent: { inputTranscription: { text: src, languageCode: lang }, outputTranscription: { text: dst }, modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: btoa(String.fromCharCode(...pcm.slice(0, 12000))) } }] } } }); }"""
    setups = f.evaluate("(n) => JSON.stringify(__sent.filter((m) => m.setup).slice(-2))", seen)
    run.check('Mở hai phiên dịch, không có lời dặn của giáo viên', setups.count('targetLanguageCode') == 2 and 'systemInstruction' not in setups and 'live-translate' in setups, setups)
    f.evaluate(say, ['vi', 'La cita es a las tres y cuarto de la tarde', 'es', 'Cuộc hẹn lúc 15 giờ 15'])
    f.wait_for_timeout(2200)
    f.evaluate(say, ['es', 'Tôi trả một trăm hai mươi peso', 'vi', 'Pago ciento veinticinco pesos'])
    f.wait_for_timeout(2200)
    turns = f.locator('.ip-turn')
    run.check('Mẫu giờ hiện đúng, có nhãn ngôn ngữ và nút nghe lại', turns.count() == 2 and 'Cuộc hẹn lúc 15 giờ 15' in turns.first.inner_text() and turns.first.get_attribute('data-to') == 'vi' and turns.last.get_attribute('data-to') == 'es-MX' and f.locator('[data-replay]').count() == 2, f.inner_text('#chat'))
    run.check('Lệch con số thì nhắc hỏi lại, câu khớp thì không', turns.first.locator('.chk').count() == 0 and turns.last.locator('.chk').count() == 1)
    run.shot('in-2-call')
    f.click('#dir')
    f.click('[data-mode=b2a]')
    f.wait_for_timeout(600)
    run.check('Đổi chiều giữa cuộc gọi, đồng hồ và câu cũ giữ nguyên', f.get_attribute('[data-mode=b2a]', 'aria-checked') == 'true' and turns.count() == 2 and f.inner_text('#clock') < '3:58' and run.mic(), f.inner_text('#clock'))
    f.click('#mic')
    f.wait_for_timeout(200)
    run.check('Tắt micro: đóng hẳn', not run.mic() and 'Micro đang tắt' in f.inner_text('#status'))
    f.click('#mic')
    f.wait_for_timeout(400)
    run.check('Bật lại micro', run.mic())
    f.evaluate("Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
    f.wait_for_timeout(200)
    run.check('Chuyển sang ứng dụng khác: micro đóng', not run.mic())
    f.evaluate("delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange'))")
    f.click('#mic')
    f.wait_for_timeout(300)
    f.click('[data-a=end]')
    run.wait(f, "!!document.querySelector('.vz-acts [data-a=start]')")
    run.check('Kết thúc: micro đóng, đã lưu', not run.mic() and 'Đã lưu vào lịch sử' in f.inner_text('#view'), f.inner_text('#view'))
    n = f.evaluate('__ws.length')
    f.locator('[data-replay]').first.click()
    f.wait_for_timeout(200)
    run.check('Nghe lại sau khi kết thúc, không mở micro hay kết nối', f.evaluate('__ws.length') == n and not run.mic())
    f.click('[data-a=home]')
    f.click('[data-a=history]')
    run.wait(f, "!!document.querySelector('details.vz-card')")
    f.click('details.vz-card summary')
    run.check('Lịch sử có đủ câu hai chiều', '15 giờ 15' in f.inner_text('#view') and f.locator('[data-read]').count() == 2)
    run.shot('in-3-history')
    f.click('details [data-del]')
    p.wait_for_timeout(400)
    p.locator('#sheet button').last.click()
    run.wait(f, "/Chưa có cuộc nào/.test(document.body.innerText)")
    run.check('Xóa được lịch sử', f.locator('details').count() == 0)
    f.click('[data-a=home]')
    p.evaluate("AppI18n.setSupport('es')")
    f.wait_for_timeout(400)
    run.close_app()
    f = run.go('/webapp/interprete', 'interprete.html')
    run.check('Người học dùng tiếng Tây Ban Nha: phải chọn ngôn ngữ kia trước', f.is_disabled('[data-a=start]') and f.input_value('#lang') == '', f.inner_text('#view')[:200])
    f.select_option('#lang', 'fr')
    run.check('Chọn xong thì bắt đầu được', f.is_enabled('[data-a=start]'))
    p.evaluate("AppI18n.setSupport('vi'); localStorage.removeItem('vz_interp_lang')")
    run.close_app()
    f = run.go('/webapp/interprete', 'interprete.html')
    f.click('[data-a=start]')
    run.wait(f, "!!document.querySelector('#mic') && !document.querySelector('#mic').disabled")
    p.evaluate('__appHardwareBack()')
    p.wait_for_timeout(400)
    run.check('Back giữa cuộc gọi: hỏi trước', p.locator('#sheet').is_visible() and run.mic())
    p.locator('#sheet button').last.click()
    p.wait_for_timeout(300)
    run.close_app()
    p.wait_for_timeout(500)
    run.check('Rời trang: micro không chạy nền', not run.mic())


def refused_mic(run):
    run.page.evaluate("localStorage.removeItem('__mic')")
    f = run.go('/webapp/profesor', 'profesor.html')
    f.click('[data-a=lesson]')
    run.wait(f, "/micro/i.test(document.querySelector('[role=alert]')?.textContent || '')")
    run.check('Từ chối micro khi gọi giáo viên: chỉ chỗ bật quyền, có lối quay lại', 'Quyền' in f.inner_text('[role=alert]') and f.locator('.vz-acts [data-a=home]').count() == 1 and not run.mic(), f.inner_text('#view')[:200])
    run.close_app()
    run.page.evaluate("localStorage.setItem('__mic', 'tone')")


def slow_mic(run):
    slow = "() => { const m = navigator.mediaDevices, real = m.getUserMedia; m.getUserMedia = (c) => new Promise((r) => setTimeout(r, 700)).then(() => real.call(m, c)); }"
    for link, path, act, name in [('/webapp/profesor', 'profesor.html', '[data-a=lesson]', 'gọi giáo viên'), ('/webapp/interprete', 'interprete.html', '[data-a=start]', 'phiên dịch')]:
        f = run.go(link, path)
        f.evaluate(slow)
        f.click(act)
        f.wait_for_timeout(200)
        f.evaluate("document.querySelector('.vz-ctl .end').click(); document.querySelector('.vz-ctl .end')?.click()")
        f.wait_for_timeout(1300)
        run.check(f'Kết thúc {name} khi đang xin quyền micro: micro không bật ngầm', not run.mic(), f.inner_text('#view')[:200])
        f.click('.vz-acts [data-a=home]')
        f.click(act)
        f.wait_for_timeout(200)
        run.page.evaluate("document.querySelector('#waClose').click()")
        run.page.wait_for_timeout(200)
        run.page.locator('#sheet button').last.click()
        run.page.wait_for_timeout(200)
        run.close_app()
        run.page.wait_for_timeout(1100)
        run.check(f'Đóng trang {name} khi đang xin quyền micro: micro không bật ngầm', not run.mic())


def layout(run, pages):
    p, bad, raw = run.page, [], []
    p.set_viewport_size({'width': 360, 'height': 740})
    big = "document.querySelectorAll('body *').forEach((e) => { e.dataset.fs = parseFloat(getComputedStyle(e).fontSize); }); document.querySelectorAll('[data-fs]').forEach((e) => e.style.setProperty('font-size', e.dataset.fs * 1.6 + 'px', 'important'))"
    for link, path, act in pages:
        f = run.go(link, path)
        if act:
            f.locator(act).first.click()
        f.evaluate(big)
        f.wait_for_timeout(250)
        bad += [(link, x) for x in f.evaluate(OVERFLOW)]
        raw += f.evaluate(RAW)
        run.close_app()
    p.evaluate("document.querySelector('#tabbar [data-view=tutor]').click()")
    p.wait_for_timeout(300)
    run.shot('lv-9-tutor')
    raw += p.evaluate(RAW)
    run.check('Màn 360 px, chữ lớn: không tràn, không lộ khóa dịch', not bad and not raw, f'{bad} {raw}')


def main():
    srv = serve()
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 390, 'height': 800}, locale='vi-VN', timezone_id='Asia/Ho_Chi_Minh', service_workers='block', args=['--autoplay-policy=no-user-gesture-required'])
        run = LiveRun(ctx)
        ctx.add_init_script(SOCKET)
        run.open()
        run.ready()
        run.page.evaluate("AppI18n.setSupport('vi')")
        run.page.evaluate("localStorage.setItem('__mic', 'tone')")
        run.page.click('#oSkip')
        run.page.wait_for_timeout(1500)
        teacher(run)
        interpreter(run)
        slow_mic(run)
        refused_mic(run)
        layout(run, [('/webapp/profesor', 'profesor.html', None), ('/webapp/profesor', 'profesor.html', '[data-topic]'), ('/webapp/profesor', 'profesor.html', '[data-a=who]'), ('/webapp/interprete', 'interprete.html', None)])
        run.check('Không gọi máy chủ nào khác', not run.external, str(run.external[:5]))
        noise = [e for e in run.errors if '503' not in e]
        run.check('Không có lỗi JavaScript', not noise, str(noise[:5]))
        ctx.close()
    srv.shutdown()
    print(f'\nE2E cuộc gọi: {sum(run.results)}/{len(run.results)} đạt')
    sys.exit(0 if all(run.results) else 1)


if __name__ == '__main__':
    main()
