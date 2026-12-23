#!/usr/bin/env python3
import json
import sys
import tempfile

from playwright.sync_api import sync_playwright

import e2e_vozneli as base
from e2e_live import KEY, SOCKET, LiveRun
from e2e_vozneli import APP, OVERFLOW, RAW, serve

base.INIT = base.INIT.replace("navigator, 'onLine', { get: () => false }", "navigator, 'onLine', { get: () => localStorage.getItem('__net') !== '0' }")
CAREER = json.loads((APP / 'bot/content/es/career.json').read_text(encoding='utf-8'))['lessons']
CHECKIN, CHANGE = 'work-hotel-checkin', 'work-hotel-cambio'


class ProRun(LiveRun):
    def pro(self, on):
        self.page.evaluate('(on) => AppPro.tryPro(on)', on)
        self.page.wait_for_timeout(200)

    def codes(self, f):
        return f.evaluate("""async (id) => { const get = [`lesson?id=${id}`, 'state', 'review', 'LESSON?id=' + id, 'x/../lesson?id=' + id, '%6cesson?id=' + id].map((u) => fetch('/api/career/' + u));
          const post = ['attempt', 'complete'].map((u) => fetch('/api/career/' + u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lesson_id: id }) }));
          const all = await Promise.all([...get, ...post]); return [all.map((r) => r.status), (await Promise.all(all.map((r) => r.text()))).join('')]; }""", CHECKIN)


def rewards(run):
    p = run.page
    f = run.go('/webapp/profesor', 'profesor.html')
    f.click('[data-a=free]')
    f.wait_for_timeout(200)
    if f.locator('[data-save]').count():
        f.click('[data-save="0"]')
    run.until("!!document.querySelector('[data-dlg]')")
    run.shot('pro-1-ask')
    run.check('Free: hỏi xem video trước khi gọi, chưa nối máy, chưa mở micro', p.locator('[data-dlg]').count() == 3 and f.evaluate('__ws.length') == 0 and not run.mic())
    p.click('[data-dlg="0"]')
    run.until("!!document.querySelector('.mock-skip')")
    run.shot('pro-2-video')
    p.click('.mock-skip')
    run.until("!!document.querySelector('[data-dlg]')")
    run.check('Đóng video giữa chừng: không có cuộc gọi', f.evaluate('__ws.length') == 0 and not run.mic(), p.inner_text('#sheetCard'))
    p.click('[data-dlg="0"]')
    run.until("!!document.querySelector('.mock-skip')")
    p.click('.mock-ad .btn.primary')
    run.wait(f, "!!document.querySelector('#mute') && !document.querySelector('#mute').disabled")
    run.check('Xem hết video: cuộc gọi bắt đầu, tối đa 4 phút', f.evaluate('__ws.length') == 1 and f.inner_text('#clock') <= '4:00', f.inner_text('#clock'))
    f.click('[data-a=hangup]')
    f.wait_for_timeout(300)
    f.evaluate('__ws.at(-1).end(1000)')
    run.close_app()


def locked(run):
    p = run.page
    f = run.go('/webapp/trabajo', 'trabajo.html')
    run.wait(f, "!!document.querySelector('[data-pro]')")
    run.shot('pro-3-locked')
    run.check('Free mở mục cho công việc: có lời giới thiệu, không có danh sách bài', f.locator('[data-lesson]').count() == 0)
    status, body = run.codes(f)
    run.check('Free: mọi đường GET và POST đều không trả nội dung', not any(s == 200 for s in status) and 'La entrada' not in body, status)
    f.click('[data-pro]')
    run.until('AppPro.paywallOpen')
    run.shot('pro-4-wall')
    text = p.inner_text('body')
    run.check('Trang gói có bảng Free và PRO, nói rõ 4 phút', 'Tối đa 4 phút' in text and 'Không giới hạn' in text and 'Tiếng Tây Ban Nha cho công việc' in text)
    p.evaluate('AppPro.closePaywall()')
    run.close_app()
    for link in (f'/webapp/leccion?id={CHECKIN}', f'/webapp/crear.html?audio={CHECKIN}', '/webapp/leccion.html?x=1&id=%77ork-hotel-checkin'):
        p.evaluate("(u) => { const b = document.createElement('button'); b.dataset.webapp = u; document.getElementById('views').appendChild(b); b.click(); b.remove(); }", link)
        p.wait_for_timeout(500)
        run.check(f'Free nhập link trực tiếp {link[:26]}…: mở trang gói, không mở bài', p.evaluate("AppPro.paywallOpen && document.getElementById('webapp').hidden"))
        p.evaluate('AppPro.closePaywall()')
    f = run.go('/webapp/leccion', 'leccion.html')
    f.evaluate("(id) => { location.href = 'leccion.html?id=' + id; }", CHECKIN)
    p.wait_for_timeout(900)
    shown = ' '.join(x.evaluate('document.body ? document.body.innerText : ""') for x in p.frames[1:])
    run.check('Đổi địa chỉ từ trong trang khác: không lộ nội dung', 'Javier' not in shown and 'La entrada' not in shown, shown[:200])
    p.evaluate('AppPro.closePaywall()')
    run.close_app()


def fill(f, scope, text):
    card = f.locator(f'{scope} .vz-card').last
    card.locator('.vz-input').fill(text)
    card.locator('[data-a=check]').click()
    f.wait_for_timeout(300)
    return card.locator('.vz-fb').inner_text()


def study(run):
    p, lesson = run.page, CAREER[CHECKIN]
    items = lesson['items']
    f = run.go('/webapp/trabajo', 'trabajo.html')
    run.wait(f, "document.querySelectorAll('[data-lesson]').length === 9")
    run.shot('pro-5-list')
    run.check('PRO thấy ba ngành, chín tình huống', f.locator('h2').count() == 3 and '0/9' in f.inner_text('#view'))
    f.click(f'[data-lesson={CHECKIN}]')
    f = run.frame('leccion.html')
    run.wait(f, "!!document.querySelector('.lv-nav')")
    run.shot('pro-6-lesson')
    run.check('Tình huống có mục Xưng hô và Xử lý sự cố', 'Xưng hô' in f.inner_text('.lv-nav') and 'Xử lý sự cố' in f.inner_text('.lv-nav'))
    f.click('[data-open=dialogue]')
    f.wait_for_timeout(500)
    for step in ('vocab', 'quiz'):
        f.click(f'.lv-nav [data-go={step}]')
        f.wait_for_timeout(700)
    for a in lesson['activities']:
        if a['type'] == 'choice':
            f.click(f"[data-act={a['id']}] .vz-opt[data-i=\"{items[a['item']]['correct']}\"]")
    f.click('.lv-nav [data-go=write]')
    f.wait_for_timeout(700)
    for i in ('o1', 'o2'):
        fill(f, f'[data-act={i}]', items[i]['model'])
    f.click('.lv-nav [data-go=address]')
    f.wait_for_timeout(700)
    said = fill(f, '[data-act=u1]', '¿Me das tu pasaporte, por favor?')
    run.shot('pro-7-usted')
    run.check('Xưng tú với khách: được nhắc và sửa sang usted', 'usted' in said and 'das → da, tu → su' in said, said)
    fill(f, '[data-act=u1]', items['u1']['model'])
    fill(f, '[data-act=u2]', items['u2']['model'])
    f.click('.lv-nav [data-go=speak]')
    f.wait_for_timeout(700)
    for r in ('r1', 'r2', 'r3'):
        fill(f, '#turn', items[r]['model'])
        f.click('#turn [data-a=next]')
        f.wait_for_timeout(200)
    f.click('.lv-nav [data-go=practice]')
    f.wait_for_timeout(700)
    fill(f, '[data-act=t1]', items['t1']['model'])
    f.click('.lv-nav [data-go=case]')
    f.wait_for_timeout(700)
    part = fill(f, '#caseSlot', 'Lo siento mucho, señor, pero ahora no hay nadie aquí.')
    run.shot('pro-8-case')
    run.check('Sự cố: báo phần đã có và phần còn thiếu', '✓ Xin lỗi khách' in part and '○ Đề xuất cách giải quyết' in part, part)
    good = fill(f, '#caseSlot', items['case']['model'])
    run.check('Sự cố: đủ bốn phần thì đạt', good.count('✓') == 4 and '○' not in good, good)
    f.click('.lv-nav [data-go=review]')
    f.wait_for_timeout(700)
    left = f.inner_text('#wrap')
    f.click('[data-complete]')
    f.wait_for_timeout(400)
    run.shot('pro-9-done')
    run.check('Hoàn tất tình huống hỏi giờ nhận phòng', 'Đã hoàn thành bài này.' in f.inner_text('#wrap'), left)
    f.click('[data-list]')
    f = run.frame('trabajo.html')
    run.wait(f, "!!document.querySelector('[data-lesson]')")
    run.check('Danh sách ghi tiến độ và câu cần ôn', '1/9' in f.inner_text('#view') and f.locator('[data-go=review]').count() == 1, f.inner_text('#view')[:200])
    f.click('[data-go=review]')
    for _ in range(2):
        run.wait(f, "!!document.querySelector('#slot .vz-card:not(.ok)')")
        fill(f, '#slot', items[f.locator('#slot .vz-card').get_attribute('data-item')]['model'])
        f.click('#slot [data-a=next]')
    run.wait(f, "/Bạn đã ôn xong/.test(document.body.innerText)")
    f.click('[data-go=home]')
    run.wait(f, "!!document.querySelector('[data-lesson]')")
    run.check('Ôn đúng thì hết câu chờ ôn', f.locator('[data-go=review]').count() == 0)
    f.click(f'[data-lesson={CHANGE}]')
    f = run.frame('leccion.html')
    run.wait(f, "!!document.querySelector('.lv-nav')")
    f.click('.lv-nav [data-go=case]')
    f.wait_for_timeout(700)
    said = fill(f, '#caseSlot', CAREER[CHANGE]['items']['case']['model'])
    run.check('Khách đòi đổi phòng: chấm xưng hô, xác nhận, phương án', said.count('✓') == 4, said)


def expired(run):
    p = run.page
    run.pro(False)
    p.wait_for_timeout(900)
    shown = ' '.join(x.evaluate('document.body ? document.body.innerText : ""') for x in p.frames[1:])
    run.check('Hết quyền khi đang mở bài: bài đóng lại', 'Andrés' not in shown, shown[:200])
    f = run.frame('trabajo.html')
    run.wait(f, "!!document.querySelector('[data-pro]')")
    text = f.inner_text('#view')
    run.shot('pro-10-expired')
    run.check('Hết quyền: vẫn đọc được lịch sử cá nhân', 'Khách hỏi giờ nhận phòng' in text and '¿Me das tu pasaporte' in text and f.locator('[data-lesson]').count() == 0, text[:300])
    run.check('Hết quyền: các đường khác bị khóa lại', not any(s == 200 for s in run.codes(f)[0]))
    run.pro(True)
    run.wait(f, "!!document.querySelector('[data-lesson]')")
    run.check('Có quyền lại: tiến độ còn nguyên', '1/9' in f.inner_text('#view'))
    run.close_app()


def narrow(run):
    p = run.page
    p.set_viewport_size({'width': 360, 'height': 740})
    p.evaluate("localStorage.setItem('vz_text_scale', '1.3')")
    for link, page in (('/webapp/trabajo', 'trabajo.html'), (f'/webapp/leccion?id={CHANGE}', 'leccion.html')):
        f = run.go(link, page)
        f.wait_for_timeout(600)
        f.evaluate("document.documentElement.style.setProperty('--vz-fs', '22px')")
        f.wait_for_timeout(200)
        wide = f.evaluate(OVERFLOW)
        run.shot('pro-11-' + page.split('.')[0])
        run.check(f'360 px, chữ lớn: {page} không tràn ngang', not wide, wide)
        run.check(f'{page} không lộ khóa dịch hay chữ kỹ thuật', not f.evaluate(RAW), f.evaluate(RAW))
        run.close_app()


def main():
    srv = serve()
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
        ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 390, 'height': 844}, locale='vi-VN', timezone_id='Asia/Ho_Chi_Minh', service_workers='block', args=['--autoplay-policy=no-user-gesture-required'])
        run = ProRun(ctx)
        ctx.add_init_script(SOCKET)
        lost = []
        ctx.on('response', lambda r: lost.append(r.url) if r.status == 404 else None)
        ctx.add_init_script("window.__ADS_SIM__ = true;")
        run.open()
        run.ready()
        run.page.evaluate("AppI18n.setSupport('vi')")
        run.page.click('#oSkip')
        run.page.wait_for_timeout(1200)
        run.page.evaluate("(k) => { localStorage.setItem('vz_gemini_keys', JSON.stringify([k])); localStorage.setItem('__mic', 'tone'); }", KEY)
        run.page.close()
        run.open()
        run.ready()
        rewards(run)
        locked(run)
        run.pro(True)
        study(run)
        expired(run)
        narrow(run)
        run.check('Không có lỗi JavaScript', not run.errors, (run.errors[:4], lost))
        ctx.close()
    srv.shutdown()
    print(f'E2E PRO: {sum(run.results)}/{len(run.results)} đạt')
    sys.exit(0 if all(run.results) else 1)


if __name__ == '__main__':
    main()
