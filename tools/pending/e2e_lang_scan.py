#!/usr/bin/env python3
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e, e2e_lesson
from playwright.sync_api import sync_playwright

e2e.PORT = 8789
LOCALES = sys.argv[1:] or ['fr-FR', 'es-ES', 'ja-JP', 'ar-SA']
KEY = 'AIzaSyTEST_KEY_1234567890abcdef'
VI = re.compile(r'[ăđơưạảầấẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹĂĐƠƯ]|(?<!\w)(và|bài|ngày|nói|tả|câu|Cô|Xong)(?!\w)', re.I)
RAW_KEY = re.compile(r'(?<![\w./@])(app|bot|priv|wp|kv|hh|ex|ak|inpage|guide)\.[a-z0-9_]+(\.[a-z0-9_]+)*(?![\w./@])')
TEXT_JS = """() => { const out = []; if (!document.body) return out;
  const vis = (e) => { if (!e || !e.getBoundingClientRect().width) return false; for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === 'none' || s.visibility === 'hidden') return false; } return true; };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const t = w.currentNode, e = t.parentElement; if (!e || e.closest('script,style,[data-lg]')) continue;
    if ((e.closest('option') ? vis(e.closest('select')) : vis(e)) && t.textContent.trim()) out.push(t.textContent.trim()); }
  document.querySelectorAll('[placeholder],[aria-label],[title],[alt]').forEach((e) => { if (!vis(e)) return;
    for (const a of ['placeholder', 'aria-label', 'title', 'alt']) { const v = e.getAttribute(a); if (v) out.push(v); } });
  return out; }"""
SEED = """
from system import learner, learning_hub as lh, teacher_memory as tm, practice_web as pw, config
u = config.LOCAL_USER_ID
skills = ['grammar_accuracy', 'listening', 'speaking_fluency', 'vocabulary_knowledge', 'pronunciation', 'writing', 'reading']
for i, sk in enumerate(skills):
    for j in range(1 if i == 0 else 4):
        tm.record_skill_evidence(u, None, skill=sk, outcome=['independent', 'with_hint', 'struggled', 'independent'][j], estimated_level='A2', note='Past simple', source=['transcript', 'teacher_live', 'grammar', 'exam_ielts'][j])
rows = [('grammar', 'grammar_review_complete', 'grammar'), ('listening', 'listening_complete', 'listening'), ('speaking', 'speaking_session_complete', 'speaking'),
        ('writing', 'writing_submit', 'writing'), ('quiz', 'quiz_submit', 'vocabulary'), ('exam_ielts', 'exam_section_complete', 'reading'),
        ('vocab6000', 'review_session_complete', 'vocabulary'), ('ai_lesson', 'lesson_complete', 'general')]
for i, (mod, ty, sk) in enumerate(rows):
    for j in range(3):
        lh.record_activity(u, {'event_id': f'seed-{mod}-{i}-{j}', 'source_module': mod, 'activity_type': ty, 'skill': sk, 'outcome': ['correct', 'incorrect', 'completed'][j], 'score': 4 + j, 'max_score': 10, 'duration_seconds': 300, 'level': 'A2'})
for w, c, ty in [('I goed there', 'I went there', 'grammar'), ('He have a car', 'He has a car', 'grammar'), ('I am agree', 'I agree', 'word_order')]:
    for _ in range(3):
        tm.record_learning_event(u, None, event='mistake', target=w, kind=ty, sentence=c)
    learner.add_mistake(u, w, c, ty, 'x')
for w in ['apple', 'journey', 'improve']:
    learner.add_vocab(u, w, 'x')
    tm.save_vocabulary(u, None, items=[{'word': w, 'meaning_vi': 'x'}], topic='travel')
q = [{'question': 'Choose: I ___ tea.', 'options': ['like', 'likes'], 'answer': 'like', 'explanation': 'x'}]
for k in ('vocab', 'mixed'):
    pw._qs_create(k, pw.QUIZ_LABELS[k], 'A2', q)
learner.start_speaking_session(u, None, mode='picture', title=pw._PIC_TITLE)
"""
HOOKS = {'worker.js': ("if (msg.type === 'update') {", "if (msg.type === 'e2eSeed') { py.runPython(msg.code); post({ type: 'log', level: 'info', text: 'E2E_SEEDED' }); return; }\n    "),
         'app.js': ('window.AppHost = {', 'window.__e2eServer = Server;\n  ')}
PAGES = ['/webapp/hoc-homnay', '/webapp/taobai', '/webapp/vip?teacher=1', '/webapp/voice', '/webapp/translator', '/webapp/exam', '/webapp/grammar',
         '/webapp/tu6000/', '/webapp/quiz', '/webapp/listening', '/webapp/speaking', '/webapp/writing', '/webapp/api-key', '/webapp/career-english']
NO_KEY_PAGES = ['/webapp/hoc-homnay', '/webapp/voice', '/webapp/speaking']


def inject(name):
    marker, extra = HOOKS[name]

    def handler(route):
        body = (e2e.WWW / name).read_text(encoding='utf-8')
        assert marker in body, f'không chèn được hook vào {name}'
        route.fulfill(status=200, content_type='text/javascript', body=body.replace(marker, extra + marker, 1))
    return handler


def leaks(*frames):
    bad = set()
    for f in frames:
        for t in f.evaluate(TEXT_JS):
            s = t.replace('Tiếng Việt', '')
            if VI.search(s) or RAW_KEY.search(s):
                bad.add(t.replace('\n', ' ')[:100])
    return sorted(bad)


def main():
    e2e.serve()
    results = []

    def check(name, bad):
        results.append(not bad)
        print(('✅' if not bad else '❌'), name, ' | '.join(bad)[:600], flush=True)

    with sync_playwright() as pw:
        b = pw.chromium.launch()
        for loc in LOCALES:
            ctx = b.new_context(viewport={'width': 400, 'height': 860}, locale=loc)
            ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e_lesson.route)
            ctx.route(re.compile(r'https://www\.youtube\.com/.*'), lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html>'))
            for name in HOOKS:
                ctx.route(re.compile(rf'http://127\.0\.0\.1:{e2e.PORT}/{re.escape(name)}(\?.*)?$'), inject(name))
            p = ctx.new_page()
            logs = []
            p.on('console', lambda m: logs.append(m.text))

            def back():
                for _ in range(2):
                    p.evaluate("document.getElementById('sheet').hidden && document.getElementById('webapp').hidden || window.__appHardwareBack()")
                    p.wait_for_timeout(400)

            def view(v):
                p.evaluate(f"window.AppNav.show('{v}')"); p.wait_for_timeout(1500)
                p.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)"); p.wait_for_timeout(700)

            def webapp(url, label):
                view('home')
                p.evaluate("(u) => AppHost.openWebApp(u, 'x')", url); p.wait_for_timeout(9000 if 'tu6000' in url else 5000)
                key = url.split('/webapp/')[1].split('?')[0].strip('/').replace('-', '_').replace('tu6000', 'vocab6000')
                fr = next((f for f in p.frames[1:] if key in f.url.replace('-', '_')), None)
                check(f'{loc} {label} {url}', ['không mở được'] if not fr else leaks(fr, p.main_frame))
                back()

            p.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
            p.wait_for_selector('#boot', state='hidden', timeout=120000)
            p.wait_for_selector('#lgGo, #oName', timeout=60000)
            check(f'{loc} chọn ngôn ngữ lần đầu', leaks(p.main_frame))
            e2e.pick_language(p)
            p.wait_for_selector('#oName', timeout=15000)
            check(f'{loc} onboarding', leaks(p.main_frame))
            p.fill('#oName', 'Chung'); p.click('#oGo')
            p.wait_for_selector('#vHome:not([hidden])', timeout=60000); p.wait_for_timeout(2000)

            for v in ('home', 'learn', 'tutor'):
                view(v)
                check(f'{loc} chưa có key: màn {v}', leaks(p.main_frame))
            for url in NO_KEY_PAGES:
                webapp(url, 'chưa có key:')
            view('home')
            p.click('#keyWarn [data-kb="toggle"]'); p.wait_for_timeout(300)
            p.click('#keyWarn [data-kb="video"]'); p.wait_for_timeout(1000)
            check(f'{loc} bảng video hướng dẫn', leaks(p.main_frame))
            back()
            p.click('#keyWarn [data-kb="enter"]'); p.wait_for_timeout(600)
            check(f'{loc} bảng Nhập API key', leaks(p.main_frame))
            back()

            p.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", KEY)
            view('settings')
            for rid, i in (('pfGoal', 2), ('pfCorrection', 3), ('pfTeacher', 2)):
                p.click('#' + rid); p.wait_for_selector(f'#sheetCard [data-i="{i}"]', timeout=10000)
                p.click(f'#sheetCard [data-i="{i}"]'); p.wait_for_timeout(1200)
            p.evaluate('AppPro.devGrant(1)')
            p.evaluate("(c) => window.__e2eServer.send({ type: 'e2eSeed', code: c })", SEED)
            end = 60
            while 'E2E_SEEDED' not in ' '.join(logs) and end:
                p.wait_for_timeout(500); end -= 1
            check(f'{loc} tạo dữ liệu học để quét', [] if end else ['không tạo được: ' + ' '.join(logs[-3:])[-300:]])

            for v in ('home', 'learn', 'tutor', 'progress', 'settings', 'library'):
                view(v)
                check(f'{loc} màn {v}', leaks(p.main_frame))
            view('progress')
            p.wait_for_selector('#pgHub .lp-skill', timeout=30000)
            for hub in ('plan', 'review', 'report'):
                view('progress')
                p.click(f'#pgHub [data-lp={hub}]'); p.wait_for_timeout(2500)
                p.evaluate("document.querySelectorAll('#sheetCard details').forEach(d => d.open = true)")
                check(f'{loc} bảng {hub}', leaks(p.main_frame))
                back()
            view('settings')
            p.evaluate("document.querySelector('#fPolicy').click()"); p.wait_for_timeout(1500)
            check(f'{loc} chính sách quyền riêng tư', leaks(p.main_frame))
            back()
            for url in PAGES:
                webapp(url, 'trang')
            ctx.close()
        b.close()
    print(f'{sum(results)}/{len(results)} đạt')
    return 0 if all(results) else 1


if __name__ == '__main__':
    sys.exit(main())
