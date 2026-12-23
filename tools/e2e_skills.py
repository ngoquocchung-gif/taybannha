#!/usr/bin/env python3
import base64
import io
import json
import math
import re
import struct
import sys
import tempfile
import time
import wave

from playwright.sync_api import sync_playwright

from e2e_vozneli import OVERFLOW, RAW, Run, serve

KEY = 'AIzaSKILLS_ONLY_0000000000'
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}
FEEDBACK = {'transcript': 'Hola, buenos días.', 'corrected': 'Hola, buenos días.', 'natural_version': 'Hola, buenos días.', 'grammar_feedback': 'Đúng.', 'vocabulary_feedback': 'Tự nhiên.',
            'pronunciation_feedback': 'Dễ nghe.', 'fluency_feedback': 'Trôi chảy.', 'encouragement': 'Lời chào rất tự nhiên.', 'retry_sentence': 'Hola, buenos días.', 'score_10': 9, 'cefr_estimate': '',
            'mistakes': [], 'pronunciation_issues': [], 'scores': {'grammar': 9, 'vocabulary': 9, 'pronunciation': 9, 'fluency': 9, 'task': 10}, 'highlights': ['Đủ ý'], 'next_focus': 'Thử hỏi thêm một câu.'}
GRADED = {'corrected': 'Hola, Ana.', 'natural_version': '', 'grammar_feedback': 'Đúng.', 'vocabulary_feedback': '', 'structure_feedback': '', 'style_feedback': '', 'spelling_feedback': '', 'strengths': 'Lời chào đủ ý.',
          'improvements': 'Có thể hỏi thăm.', 'model_answer': 'Hola, Ana. ¿Cómo estás?', 'next_task': 'Hỏi bạn khỏe không.', 'score_10': 9, 'cefr_estimate': 'A1', 'errors': [],
          'criteria': {'task': 10, 'grammar': 9, 'vocabulary': 9, 'structure': 9, 'spelling': 9}}
LISTEN = {'title': 'En la tienda', 'topic': 'compras', 'situation': 'Hỏi giá trong cửa hàng',
          'transcript': 'Hola, buenos días. Busco una camisa azul. ¿Cuánto cuesta esta? Cuesta veinte euros. Es muy bonita. Me la llevo. ¿Puedo pagar con tarjeta? Sí, claro. Muchas gracias. Hasta luego. ' * 2,
          'questions': [{'question': f'¿Qué compra? {i}', 'options': ['Una camisa', 'Un libro', 'Un café', 'Una mesa'], 'answer': 'A', 'explanation': 'Cô ấy tìm áo sơ mi.'} for i in range(4)],
          'vocabulary': [{'word': 'camisa', 'meaning': 'áo sơ mi'}, {'word': 'tarjeta', 'meaning': 'thẻ'}, {'word': 'azul', 'meaning': 'xanh dương'}]}


def tone():
    out = io.BytesIO()
    with wave.open(out, 'wb') as f:
        f.setnchannels(1), f.setsampwidth(2), f.setframerate(24000)
        f.writeframes(b''.join(struct.pack('<h', int(6000 * math.sin(i / 9))) for i in range(24000)))
    return base64.b64encode(out.getvalue()).decode()


class SkillRun(Run):
    def __init__(self, ctx):
        super().__init__(ctx)
        self.prompts, self.spoken = [], []

    def route(self, route):
        req = route.request
        if 'generativelanguage.googleapis.com' not in req.url:
            return super().route(route)
        if req.method == 'OPTIONS':
            return route.fulfill(status=204, headers=CORS)
        if ':generateContent' not in req.url:
            return route.fulfill(status=503, headers=CORS, body='{}')
        parts = json.loads(req.post_data)['contents'][0]['parts']
        if '-tts' in req.url:
            self.spoken.append(parts[0])
            return route.fulfill(headers=CORS, json={'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'inlineData': {'mimeType': 'audio/wav', 'data': tone()}}]}}]})
        text = next(p['text'] for p in parts if 'text' in p)
        self.prompts.append((text, len(parts)))
        if 'speaking challenge for' in text:
            out = {'title': 'Saludar', 'a_prompt_en': 'Saluda a tu vecina.', 'prompt_vi': 'Chào cô hàng xóm.', 'followups': ['¿Qué le dices por la noche?'], 'vocabulary': ['buenos días', 'vecina', 'hasta luego'], 'grammar_focus': 'saludos'}
        elif 'Spanish speaking coach' in text:
            out = FEEDBACK
        elif 'writing challenge for' in text:
            out = {'title': 'Un saludo', 'prompt_en': 'Saluda a tu amiga Ana.', 'prompt_vi': 'Chào bạn Ana.', 'requirements': ['Saludar a Ana'], 'vocabulary': ['hola', 'amiga', 'buenos días'], 'grammar_focus': 'saludos'}
        elif 'Spanish writing coach' in text:
            out = GRADED
        elif 'listening comprehension lesson' in text:
            out = LISTEN
        elif 'multiple-choice questions' in text:
            out = [{'question': f'Yo ___ de Vietnam. ({i})', 'options': ['soy', 'estoy', 'tengo', 'hay'], 'answer': 0, 'explanation': 'Nguồn gốc dùng ser.'} for i in range(24)]
        else:
            return route.fulfill(status=400, headers=CORS, json={'error': {'message': 'unknown prompt'}})
        return route.fulfill(headers=CORS, json={'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': json.dumps(out, ensure_ascii=False)}]}}]})

    def page_of(self, path, box='exView'):
        end = time.time() + 20
        while time.time() < end:
            for f in self.page.frames:
                if path in f.url:
                    try:
                        if f.evaluate(f"document.readyState === 'complete' && !!document.getElementById('{box}')?.children.length"):
                            return f
                    except Exception:
                        pass
            self.page.wait_for_timeout(100)
        raise TimeoutError('không mở được ' + path)

    def skill(self, name):
        self.page.evaluate("(u) => { const b = document.createElement('button'); b.dataset.webapp = u; document.getElementById('views').appendChild(b); b.click(); b.remove(); }", '/webapp/' + name)
        f = self.page_of(name + '.html')
        self.wait(f, "document.body.dataset.screen === 'home' && !document.querySelector('.ex-spin')")
        return f

    def wait(self, f, expr, timeout=30):
        end = time.time() + timeout
        while not f.evaluate(expr):
            if time.time() > end:
                self.shot('skills-timeout')
                raise TimeoutError(expr + ' | ' + f.evaluate('document.body.innerText')[:500] + ' | ' + ' | '.join(self.errors[-3:]))
            self.page.wait_for_timeout(100)


def sounds(run):
    p = run.page
    f = run.go('/webapp/sonidos', 'sonidos.html')
    run.check('Trang nghe nói đọc có ba phần', f.locator('.vz-row').count() == 14, str(f.locator('.vz-row').count()))
    run.shot('sk-1-home')
    f.locator('[data-open="sound:r-rr"]').click()
    f.wait_for_timeout(300)
    run.shot('sk-2-rr')
    p.evaluate("window.__spoken.length = 0")
    f.evaluate("window.__spoken.length = 0")
    f.locator('.vz-say[data-say="perro"]').first.click()
    f.wait_for_timeout(150)
    run.check('Nghe mẫu đúng vùng Mexico', f.evaluate("window.__spoken.at(-1).join('|')") == 'perro|es-MX', str(f.evaluate('window.__spoken')))
    box = f.locator('[data-cmp]').first
    box.locator('[data-rec]').click()
    f.wait_for_timeout(300)
    run.check('Từ chối micro: nói rõ và vẫn nghe được', 'quyền dùng micro' in box.inner_text() and f.locator('.vz-say').count() > 5)
    p.evaluate("localStorage.setItem('__mic', 'silent')")
    box.locator('[data-rec]').click()
    f.wait_for_timeout(700)
    box.locator('[data-rec]').click()
    f.wait_for_timeout(500)
    run.check('Bản ghi không có tiếng: mời thử lại, không cho nghe', 'Chưa nghe thấy tiếng' in box.inner_text() and box.locator('[data-mine]').is_hidden(), box.inner_text())
    p.evaluate("localStorage.setItem('__mic', 'tone')")
    box.locator('[data-rec]').click()
    f.wait_for_timeout(700)
    box.locator('[data-rec]').click()
    f.wait_for_timeout(600)
    run.check('Ghi xong nghe lại được, không có điểm phát âm', box.locator('[data-mine]').is_visible() and not re.search(r'\d+\s*(%|/10|điểm)', box.inner_text()), box.inner_text())
    box.locator('[data-mine]').click()
    second = f.locator('[data-cmp]').nth(1)
    second.locator('[data-rec]').click()
    f.wait_for_timeout(300)
    p.evaluate('__appHardwareBack()')
    p.wait_for_timeout(400)
    run.check('Quay lại khi đang ghi thì tắt micro', p.evaluate("window.__tracks.every((x) => x.readyState === 'ended')") and f.locator('[data-open]').count() == 14)
    p.evaluate("localStorage.setItem('__speech', '1')")
    run.close_app()
    f = run.go('/webapp/sonidos', 'sonidos.html')
    f.locator('[data-open="sound:r-rr"]').click()

    def hear(said):
        p.evaluate("(s) => localStorage.setItem('__said', JSON.stringify(s))", said)
        f.locator('[data-hear]').first.click()
        f.wait_for_timeout(300)
        return f.locator('.vz-card').first.locator('[role=status]').inner_text()
    run.check('Máy nghe một từ: chỉ nêu chữ máy đoán', 'không phải điểm' in hear({'alts': ['perro']}) and p.evaluate('window.__heardLang') == 'es-MX')
    run.check('Máy phân vân hai từ: không phán', 'chưa phân biệt' in hear({'alts': ['pero', 'perro']}))
    run.check('Thiếu nhận dạng tiếng Tây Ban Nha: nói rõ', 'chưa nhận được giọng nói' in hear({'error': 'language-not-supported'}))
    f.locator('[data-guess]').click()
    for _ in range(6):
        f.wait_for_timeout(120)
        heard = f.evaluate('window.__spoken.at(-1)[0]')
        f.locator('.vz-opt', has=f.locator('b', has_text=re.compile(f'^{re.escape(heard)}$'))).click()
        f.locator('[data-next]').click()
    run.check('Đoán đúng sáu từ', '6/6' in f.inner_text('#view'), f.inner_text('#view'))
    f.locator('[data-back]').click()
    p.evaluate('__appHardwareBack()')
    f.wait_for_timeout(300)
    f.locator('[data-open="loop:es-a1-cafe-001"]').click()
    f.wait_for_timeout(200)
    line = f.evaluate('window.__spoken.at(-1)[0]')
    run.check('Vòng nghe bắt đầu không có chữ', line not in f.inner_text('#view') and f.locator('.vz-opt').count() == 3, f.inner_text('#view'))
    run.shot('sk-3-loop')
    for n in range(4):
        line = f.evaluate('window.__spoken.at(-1)[0]')
        seg = f.evaluate("(x) => ES_CONTENT.lessons[0].segments.filter((s) => s.kind === 'dialogue' && EsUI.regional(s.text) === x).map((s) => s.id)", line)
        if n == 0:
            f.locator('#hint').click()
            run.check('Gợi ý hiện chữ', line in f.inner_text('#text'))
        for s in seg:
            if f.locator(f'.vz-opt[data-id="{s}"]').count():
                f.locator(f'.vz-opt[data-id="{s}"]').click()
        run.check(f'Câu {n + 1}: hiểu xong mới tới nhắc lại và so sánh', f.locator('[data-cmp]').count() == 1)
        f.locator('[data-next]').click()
        f.wait_for_timeout(120)
    run.check('Cuối vòng là câu nói mới của mình', f.locator('#slot .vz-input').count() == 1 and f.locator('#slot [data-a=mic]').count() == 1)
    model = f.evaluate("EsUI.regional(EsUI.grader.items[document.querySelector('#slot .vz-card').dataset.item].model)")
    f.fill('#slot .vz-input', model)
    f.locator('#slot [data-a=check]').click()
    f.wait_for_timeout(300)
    f.locator('#slot [data-a=next]').click()
    run.check('Điểm vòng nghe không tính câu đã xem gợi ý', '3/4' in f.inner_text('#view'), f.inner_text('#view'))
    f.locator('[data-back]').click()
    f.locator('[data-open="read:horario"]').click()
    f.locator('[data-flip="1"]').click()
    for n, i in ((0, 1), (1, 0), (2, 2)):
        f.locator(f'[data-q="{n}"] .vz-opt').nth(i).click()
    f.fill('.vz-input', 'A las nueve.')
    f.locator('[data-model]').click()
    run.check('Bài đọc: hiện nghĩa, chấm đáp án, câu ngắn chỉ so mẫu', 'Thứ hai' in f.inner_text('#view') and f.locator('.vz-opt.right').count() == 3 and f.locator('.vz-opt.wrong').count() == 1 and 'vẫn tốt' in f.inner_text('#model'))
    run.shot('sk-4-read')
    f.locator('[data-end]').click()
    run.check('Đọc xong ghi 2/3', '2/3' in f.inner_text('#view'))
    f.evaluate('LearningEvents.flush()')
    f.wait_for_timeout(1200)
    run.close_app()
    p.evaluate("localStorage.removeItem('__speech')")
    ev = run.api('GET', '/api/learning/overview')
    run.check('Buổi luyện vào Tiến độ', ev.get('ok') is not False and ('reading' in json.dumps(ev)), json.dumps(ev)[:300])


def speaking(run):
    p = run.page
    p.evaluate("(k) => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", KEY)
    p.evaluate("localStorage.removeItem('__mic')")
    p.close()
    run.open()
    run.ready()
    p = run.page
    f = run.skill('speaking')
    f.locator('[data-mode=task]').click()
    run.wait(f, "!!document.getElementById('mic')")
    run.shot('sk-5-speak')
    prompt = run.prompts[-1][0]
    run.check('Đề nói: tiếng Tây Ban Nha vùng Mexico, giải thích tiếng Việt', 'Spanish (Mexico)' in prompt and 'Vietnamese' in prompt and 'English speaking' not in prompt)
    f.click('#mic')
    f.wait_for_timeout(400)
    run.check('Từ chối micro: vẫn có lối gõ', f.locator('#typeIt').is_visible() and 'micro' in f.inner_text('#recBox'))
    f.click('#typeIt')
    f.fill('#said', 'Hola, buenos días.')
    f.click('#sendText')
    run.wait(f, "document.body.dataset.screen === 'result'")
    text = f.inner_text('#exView')
    run.check('Bài gõ: không có nhận xét phát âm hay tốc độ', 'Dễ nghe' not in text and 'Trôi chảy' not in text and 'Nhịp nói' not in text and run.prompts[-1][1] == 1, text[:600])
    p.evaluate("localStorage.setItem('__mic', 'tone')")
    f.click('#again')
    run.wait(f, "!!document.getElementById('mic')")
    f.evaluate("() => { const m = navigator.mediaDevices, real = m.getUserMedia; m.getUserMedia = (c) => new Promise((r) => setTimeout(r, 500)).then(() => real.call(m, c)); }")
    f.evaluate("() => { const b = document.getElementById('mic'); b.click(); b.click(); }")
    run.wait(f, "!!document.getElementById('recDone')")
    f.wait_for_timeout(700)
    run.check('Chạm micro hai lần chỉ mở một micro', p.evaluate("window.__tracks.filter((x) => x.readyState === 'live').length") == 1)
    f.wait_for_timeout(1500)
    f.click('#recDone')
    run.wait(f, "!!document.getElementById('send') && !document.getElementById('send').disabled")
    f.click('#send')
    run.wait(f, "document.body.dataset.screen === 'result'")
    last = run.prompts[-1]
    run.check('Lời chào ngắn được chấm theo mục tiêu', '9' in f.inner_text('.px-res') and last[1] == 2 and 'Seseo' in last[0] and 'cannot score above' not in last[0])
    run.shot('sk-6-speak-result')
    f.locator('.px-spk').first.click()
    f.wait_for_timeout(1500)
    run.check('Đọc mẫu bằng giọng đúng vùng', 'es-MX' in str(f.evaluate('window.__spoken.at(-1)')) or (bool(run.spoken) and 'Mexican' in json.dumps(run.spoken[-1])), str(run.spoken[-1:]))
    f.click('#again')
    run.wait(f, "!!document.getElementById('mic')")
    f.click('#mic')
    f.click('#exBack')
    f.wait_for_timeout(1200)
    run.check('Quay lại khi đang xin quyền: micro không bật ngầm', p.evaluate("window.__tracks.every((x) => x.readyState === 'ended')"))
    run.close_app()


def others(run):
    f = run.skill('writing')
    f.locator('[data-mode=email]').click()
    run.wait(f, "!!document.getElementById('ta')")
    f.fill('#ta', 'Hola, Ana.')
    f.click('#send')
    run.wait(f, "document.body.dataset.screen === 'result'")
    text, prompt = f.inner_text('#exView'), run.prompts[-1][0]
    run.check('Viết một lời chào hai từ: chấm được, không bị trừ vì ngắn', '9' in f.inner_text('.px-res') and 'Ngắn cũng được' not in text, text[:300])
    run.check('Lời nhắc chấm viết: theo mục tiêu', 'under 15 words' not in prompt and 'Do not lower the score because it is short' in prompt)
    run.close_app()
    f = run.skill('listening')
    f.click('#go')
    run.wait(f, "!!document.getElementById('ans')", 60)
    run.check('Bài nghe: có tiếng, chưa lộ chữ', LISTEN['transcript'][:25] not in f.inner_text('#exView') and 'Mexican' in json.dumps(run.spoken[-1]), str(run.spoken[-1:])[:300])
    f.click('#ans')
    for _ in range(4):
        f.locator('.px-opt').first.click()
        run.wait(f, "!document.getElementById('nextBar').hidden")
        f.click('#next')
        f.wait_for_timeout(200)
    run.check('Bài nghe: đúng 4/4, hết bài mới có bản chép', '100%' in f.inner_text('#exView') and 'Busco una camisa' in f.inner_text('#exView'))
    run.shot('sk-7-listen')
    run.close_app()
    f = run.skill('quiz')
    f.locator('[data-t=grammar]').click()
    run.wait(f, "/soy/.test(document.body.innerText)")
    run.check('Kiểm tra: câu hỏi tiếng Tây Ban Nha', 'Vietnam' in f.inner_text('#exView'))
    run.close_app()


def layout(run):
    p, bad, raw = run.page, [], []
    p.set_viewport_size({'width': 360, 'height': 740})
    for u in ('sound:vocales', 'sound:h', 'loop:es-a1-cafe-001', 'read:familia'):
        f = run.go('/webapp/sonidos', 'sonidos.html')
        f.locator(f'[data-open="{u}"]').click()
        f.evaluate("document.querySelectorAll('body *').forEach((e) => { const s = parseFloat(getComputedStyle(e).fontSize); e.dataset.fs = s; }); document.querySelectorAll('[data-fs]').forEach((e) => e.style.setProperty('font-size', e.dataset.fs * 1.6 + 'px', 'important'))")
        f.wait_for_timeout(200)
        bad += [(u, x) for x in f.evaluate(OVERFLOW)]
        raw += f.evaluate(RAW)
        run.close_app()
    p.evaluate("document.querySelector('#tabbar [data-view=learn]').click()")
    p.wait_for_timeout(300)
    raw += p.evaluate(RAW)
    bad += [('learn', x) for x in p.evaluate(OVERFLOW)]
    run.shot('sk-8-learn')
    run.check('Mở lại app: mọi ô ở Học tập có chữ', p.evaluate("[...document.querySelectorAll('#vLearn .ai-tile b, #vLearn .exam-card b, #vLearn h3')].every((x) => x.textContent.trim())"))
    run.check('Màn 360 px, chữ lớn: không tràn, không lộ khóa dịch', not bad and not raw, f'{bad} {raw}')


def main():
    srv = serve()
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 390, 'height': 800}, locale='vi-VN', timezone_id='Asia/Ho_Chi_Minh', service_workers='block', args=['--autoplay-policy=no-user-gesture-required'])
        run = SkillRun(ctx)
        ctx.on('response', lambda r: run.errors.append(r.url) if r.status == 404 else None)
        run.open()
        run.ready()
        run.page.evaluate("AppI18n.setSupport('vi')")
        run.page.click('#oSkip')
        run.page.wait_for_timeout(1500)
        sounds(run)
        speaking(run)
        others(run)
        layout(run)
        run.check('Ngoài Google Gemini không gọi máy chủ nào', not run.external, str(run.external[:5]))
        noise = [e for e in run.errors if '503' not in e]
        run.check('Không có lỗi JavaScript', not noise, str(noise[:5]))
        ctx.close()
    srv.shutdown()
    print(f'\nE2E kỹ năng: {sum(run.results)}/{len(run.results)} đạt')
    sys.exit(0 if all(run.results) else 1)


if __name__ == '__main__':
    main()
