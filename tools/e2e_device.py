#!/usr/bin/env python3
import sys
import tempfile
import time

from playwright.sync_api import sync_playwright

from e2e_language import PAGES, page_of
from e2e_vozneli import OVERFLOW, WWW, Run, serve

ROOTS = ['home', 'learn', 'tutor', 'progress', 'settings']
CONTRAST = r"""() => {
  const parse = c => { let m = c.match(/rgba?\(([^)]+)\)/); if (m) { const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
    m = c.match(/color\(srgb\s+([^)]+)\)/); if (m) { const p = m[1].split(/[ \/]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1]; } return null; };
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const blend = (top, bot) => { const a = top[3]; return [top[0] * a + bot[0] * (1 - a), top[1] * a + bot[1] * (1 - a), top[2] * a + bot[2] * (1 - a), 1]; };
  const bgOf = el => { const stack = []; for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.backgroundImage && cs.backgroundImage !== 'none' && /gradient/.test(cs.backgroundImage)) { const m = cs.backgroundImage.match(/rgba?\([^)]+\)|color\(srgb[^)]+\)/); const g = m && parse(m[0]); if (g) { stack.push(g); if (g[3] >= 1) break; } } const c = parse(cs.backgroundColor); if (c && c[3] > 0) { stack.push(c); if (c[3] >= 1) break; } } let bg = [255, 255, 255, 1]; if (stack.length && stack[stack.length - 1][3] >= 1) bg = stack.pop(); while (stack.length) bg = blend(stack.pop(), bg); return bg; };
  const out = []; const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const t = walker.currentNode; const txt = t.textContent.trim(); if (txt.length < 2) continue;
    const el = t.parentElement; if (!el || seen.has(el)) continue; seen.add(el);
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === 'hidden' || +cs.opacity === 0 || el.closest('[hidden],.hide,script,style,option,:disabled,[aria-disabled="true"]')) continue;
    let hiddenAnc = false; for (let e = el; e; e = e.parentElement) if (getComputedStyle(e).display === 'none') { hiddenAnc = true; break; } if (hiddenAnc) continue;
    let op = 1; for (let e = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity;
    const fg0 = parse(cs.color) || [0, 0, 0, 1]; const bg = bgOf(el); const fg = blend([fg0[0], fg0[1], fg0[2], fg0[3] * op], bg);
    const L1 = lum(fg), L2 = lum(bg); const ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
    out.push({ txt: txt.slice(0, 40), ratio: Math.round(ratio * 100) / 100, tag: el.tagName, cls: el.className && el.className.baseVal === undefined ? el.className : '', fg: cs.color, bg: 'rgb(' + bg.slice(0, 3).map(Math.round).join(',') + ')' });
  }
  return out;
}"""
SMALL = """() => [...document.querySelectorAll('button, a[href], select')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && !e.closest('[hidden], details:not([open]) > :not(summary)') && getComputedStyle(e).visibility !== 'hidden' && !e.closest('p') && (r.height < 32 || r.width < 32); }).map((e) => (e.textContent || e.getAttribute('aria-label') || e.className).trim().slice(0, 30)).slice(0, 5)"""
RTL = "(() => { document.documentElement.dir = 'rtl'; window.scrollTo(0, 0); })()"
RTL_OVER = OVERFLOW.replace('r.right <= w + 1 || r.left >= w', 'r.left >= -1 || r.right <= 0')
BIG = "(z) => { const all = [...document.querySelectorAll('body, body *')].filter((e) => e.style), size = all.map((e) => parseFloat(getComputedStyle(e).fontSize)); all.forEach((e, i) => e.style.setProperty('font-size', size[i] * z + 'px', 'important')); }"


def swipe(cdp, x0, x1, y=420, steps=8):
    send = lambda kind, x=None: cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if x is None else [{'x': x, 'y': y}]})
    send('touchStart', x0)
    for i in range(1, steps + 1):
        send('touchMove', x0 + (x1 - x0) * i / steps)
        time.sleep(0.016)
    send('touchEnd')


def surfaces(run):
    p = run.page
    for view in ROOTS:
        p.evaluate('(v) => AppNav.show(v)', view)
        p.wait_for_timeout(450)
        yield view, p
    for link, path in PAGES:
        if (WWW / 'webapp' / path).exists():
            f = page_of(run, link, path)
            f.wait_for_timeout(450)
            yield link.split('/')[-1], f
            run.close_app()


def colours(run, scheme):
    bad, weak, seen, small = [], [], 0, []
    for name, f in surfaces(run):
        rows = f.evaluate(CONTRAST)
        seen += len(rows)
        bad += [(name, x['txt'], x['ratio'], x['fg'], x['bg']) for x in rows if x['ratio'] < 3]
        weak += [(name, x['txt'], x['ratio']) for x in rows if 3 <= x['ratio'] < 4.5]
        small += [(name, x) for x in f.evaluate(SMALL)]
        run.shot(f'device-{scheme}-' + name.replace('?', '-').replace('#', '-').replace('/', '').replace('=', '-'))
    run.check(f'Chế độ {scheme}: {seen} đoạn chữ đều đọc được, tương phản từ 3:1', seen > 200 and not bad, bad[:8])
    print(f'  · {scheme}: {len(weak)} đoạn từ 3:1 đến 4,5:1', weak[:6])
    run.check(f'Chế độ {scheme}: không có nút nhỏ hơn 32 px', not small, small[:10])


def big_and_rtl(run):
    wide, rtl = [], []
    for name, f in surfaces(run):
        f.evaluate(RTL)
        f.wait_for_timeout(120)
        rtl += [(name, x) for x in f.evaluate(RTL_OVER)]
        f.evaluate("document.documentElement.dir = 'ltr'")
        f.evaluate(BIG, 1.6)
        f.wait_for_timeout(120)
        wide += [(name, x) for x in f.evaluate(OVERFLOW)]
        f.evaluate("document.querySelectorAll('body, body *').forEach((e) => e.style && e.style.removeProperty('font-size'))")
    run.check('Chữ to 160% ở 360 px: mọi tab và trang không tràn ngang', not wide, wide[:8])
    run.check('Ép chiều phải sang trái: mọi tab và trang không tràn ngang', not rtl, rtl[:8])


def swipes(run, ctx):
    p, cdp = run.page, ctx.new_cdp_session(run.page)
    p.evaluate("AppNav.show('home')")
    p.wait_for_timeout(500)
    path = []
    for x0, x1 in [(300, 80)] * 4 + [(80, 300)] * 4:
        swipe(cdp, x0, x1)
        p.wait_for_timeout(450)
        path.append(p.evaluate('AppNav.view'))
    run.check('Vuốt ngang đi hết năm tab rồi quay về', path == ROOTS[1:] + ROOTS[-2::-1], path)
    swipe(cdp, 300, 80)
    p.wait_for_timeout(450)
    f = page_of(run, '/webapp/leccion', 'leccion.html')
    f.wait_for_timeout(300)
    p.evaluate('__appHardwareBack()')
    p.wait_for_timeout(400)
    run.check('Mở bài từ tab Học rồi Back: về đúng tab Học', p.evaluate('AppNav.view') == 'learn' and p.evaluate("document.getElementById('webapp').hidden"))


def no_call(run):
    p = run.page
    p.evaluate("localStorage.setItem('vz_gemini_keys', JSON.stringify(['AIzaDEVICE_ONLY_0000000000'])); localStorage.setItem('vz_live_save', 'false')")
    said = {}
    for link, path, act in (('/webapp/profesor', 'profesor.html', '[data-a=lesson]'), ('/webapp/interprete', 'interprete.html', '[data-a=start]')):
        f = page_of(run, link, path)
        f.click(act)
        f.wait_for_timeout(1500)
        said[path] = f.inner_text('#view')
        run.close_app()
    run.check('Không mạng: giáo viên nói rõ chưa gọi được vì mất mạng, có lối quay lại', 'Không có mạng' in said['profesor.html'] and 'Về trang giáo viên' in said['profesor.html'], said['profesor.html'][:260])
    run.check('Từ chối micro: phiên dịch nói rõ cần micro, có lối quay lại', 'từ chối quyền micro' in said['interprete.html'] and 'Quay lại' in said['interprete.html'], said['interprete.html'][:260])
    p.evaluate("localStorage.removeItem('vz_gemini_keys')")


def reload_mid_lesson(run):
    p = run.page
    f = page_of(run, '/webapp/leccion?id=es-a1-cafe-001', 'leccion.html')
    f.evaluate("LessonView.open('dialogue'); LessonView.open('vocab')")
    f.wait_for_timeout(500)
    p.evaluate("document.getElementById('waMore').click()")
    p.click('[data-wa=reload]')
    p.wait_for_timeout(1500)
    f = run.frame('leccion.html')
    run.check('Tải lại trang giữa bài: mở lại đúng trang đang học', f.evaluate('LessonView.current()') == 'vocab', f.evaluate('LessonView.current()'))
    run.close_app()


def main():
    srv = serve()
    results = []
    with sync_playwright() as pw:
        for scheme in ('light', 'dark'):
            with tempfile.TemporaryDirectory() as tmp:
                ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 360, 'height': 780}, locale='vi-VN', color_scheme=scheme, has_touch=True, service_workers='block')
                run = Run(ctx)
                run.open()
                run.ready()
                run.page.click('#oSkip')
                run.page.wait_for_timeout(1000)
                run.check(f'Máy ở chế độ {scheme}: app tự theo', run.page.evaluate('document.documentElement.dataset.theme') == scheme)
                run.page.evaluate('AppPro.tryPro(true)')
                colours(run, scheme)
                if scheme == 'light':
                    big_and_rtl(run)
                    swipes(run, ctx)
                    reload_mid_lesson(run)
                    quiet = run.external[:]
                    no_call(run)
                    run.external[:] = quiet + [x for x in run.external[len(quiet):] if '/v1beta/models?' not in x]
                noise = [x for x in run.errors if 'denied' not in x]
                run.check(f'Chế độ {scheme}: không có lỗi JavaScript', not noise, noise[:4])
                run.check(f'Chế độ {scheme}: không gọi mạng ngoài', not run.external, run.external[:4])
                results += run.results
                ctx.close()
    srv.shutdown()
    print(f'E2E màn hình và thao tác: {sum(results)}/{len(results)} đạt')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
