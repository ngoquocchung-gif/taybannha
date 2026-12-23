#!/usr/bin/env python3
import sys, re, json, base64
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright
def _sit(i):
    return {'title': f'Situation {i}', 'context_vi': f'Tình huống {i} ở quán cà phê', 'context_en': f'Cafe situation {i}',
            'dialogue': [{'character_id': 'c1', 'speaker': 'Barista', 'gender': 'male', 'emotion': 'friendly', 'text': 'Hi, what can I get you today?'},
                         {'character_id': 'c2', 'speaker': 'You', 'gender': 'female', 'emotion': 'polite', 'text': 'A small latte, please.'},
                         {'character_id': 'c1', 'speaker': 'Barista', 'gender': 'male', 'emotion': 'cheerful', 'text': 'For here or to go?'},
                         {'character_id': 'c2', 'speaker': 'You', 'gender': 'female', 'emotion': 'relieved', 'text': 'To go, thank you.'}]}
LESSON = {'title': 'Ordering coffee', 'level': 'A1', 'introduction_en': 'Today you learn to order coffee politely.', 'introduction_vi': 'Hôm nay bạn học gọi cà phê lịch sự.',
  'vocabulary': [{'word': w, 'meaning_vi': vi, 'example': f'I would like a {w}.', 'ipa': '/x/'} for w, vi in [('latte','cà phê sữa'),('takeaway','mang đi'),('cup','cốc'),('menu','thực đơn'),('bill','hóa đơn'),('sugar','đường'),('milk','sữa')]],
  'characters': [{'character_id': 'c1', 'name': 'Barista', 'gender': 'male', 'personality': 'friendly, quick', 'speaking_style': 'upbeat, quick'},
                 {'character_id': 'c2', 'name': 'You', 'gender': 'female', 'personality': 'polite, curious', 'speaking_style': 'calm, clear'}],
  'situations': [_sit(i) for i in range(1,5)], 'grammar_point': {'title': 'Polite requests', 'explanation_vi': 'Dùng would like + please'},
  'quiz': {'questions': [{'question': f'Q{i}?', 'options': ['a','b','c'], 'answer': 'a'} for i in range(4)]},
  'practice': [{'question': 'Order a tea.', 'answer': 'A tea, please.'}], 'speaking_prompt': {'en': 'Order your favourite drink.', 'vi': 'Gọi đồ uống bạn thích.'},
  'audio_script': [{'speaker': 'Barista', 'text': 'Hi, what can I get you today?'}], 'image_scene': 'A cozy cafe counter',
  'learning_objectives': ['Order a drink', 'Ask for the bill', 'Say for here or to go'], 'skill_difficulty': {'vocabulary': 1, 'grammar': 1, 'listening': 1, 'speaking': 1, 'writing': 1},
  'pronunciation': {'target': 'latte', 'drill_sentences': ['A latte, please.']},
  'focus': {'vocabulary_words': ['latte','cup','menu','bill'], 'grammar_topic': 'would like', 'pronunciation_target': 'latte', 'communication_goal': 'Order coffee'},
  'listening': {'transcript': 'A: Hi. B: A latte please.', 'questions': ['What does B order?', 'Is it to go?']},
  'speaking': {'prompts': ['Order a latte.', 'Ask for the bill.'], 'target_grammar': 'would like'},
  'writing': {'prompt': 'Write 4 sentences about your favourite cafe.', 'requirements': ['Use 3 new words', 'Use would like']},
  'review': {'quick_review': ['latte','cup'], 'next_review_focus': ['would like']},
  'assessment': {'success_criteria': ['Order a drink', 'Ask for the bill']}}
def route(rt):
    req = rt.request
    url = req.url
    try: body = req.post_data_json
    except Exception: body = None
    txt = ''
    try: txt = '\n'.join(p.get('text','') for p in body['contents'][0]['parts'])
    except Exception: pass
    gc = (body or {}).get('generationConfig') or {}
    if 'AUDIO' in json.dumps(gc):
        return rt.fulfill(status=200, content_type='application/json', body=json.dumps({'candidates': [{'content': {'parts': [{'inlineData': {'mimeType': 'audio/L16;codec=pcm;rate=24000', 'data': base64.b64encode(b'\0\0' * 24000).decode()}}]}}]}))
    if 'illustration prompt' in txt:
        return rt.fulfill(status=200, content_type='application/json', body=json.dumps(e2e.text_reply({'prompt': 'A cozy cafe counter with a barista'})))
    if ':generateContent' in url and gc.get('responseMimeType') == 'application/json':
        return rt.fulfill(status=200, content_type='application/json', body=json.dumps(e2e.text_reply(LESSON)))
    return e2e.route_google(rt)


def open_app(pw, ctx_extra=None, init_script=None):
    b = pw.chromium.launch()
    ctx = b.new_context(viewport={'width': 400, 'height': 860}, locale='vi-VN')
    if init_script:
        ctx.add_init_script(init_script)
    ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), route)
    if ctx_extra:
        ctx_extra(ctx)
    return b, ctx


def create_lesson(page):
    page.evaluate("(u)=>{const b=document.createElement('button');b.dataset.webapp=u;b.innerHTML='<b>x</b>';document.getElementById('vHome').appendChild(b);b.click();b.remove();}", '/webapp/hoc-homnay')
    page.wait_for_timeout(5000)
    fr = next(f for f in page.frames if 'hoc_homnay' in f.url)
    fr.click('button.tab[data-view=create]'); page.wait_for_timeout(500)
    fr.click('#start')
    for i in range(60):
        page.wait_for_timeout(1500)
        st = fr.inner_text('#status') if fr.query_selector('#status') else ''
        if 'lỗi' in st.lower() or 'hiển thị' in st or 'xong' in st.lower() or 'hoàn tất' in st.lower(): break
    page.wait_for_timeout(3000)
    return fr


def main():
    e2e.PORT = 8769
    e2e.serve()
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width':400,'height':860})
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), route)
        page = ctx.new_page(); errs=[]
        page.on('console', lambda m: (m.type=='error' or 'ERROR' in m.text) and errs.append(m.text[:300]))
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=10000)
        page.fill('#oName','Chung'); page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef'); page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000); page.wait_for_timeout(1500)
        page.evaluate("(u)=>{const b=document.createElement('button');b.dataset.webapp=u;b.innerHTML='<b>x</b>';document.getElementById('vHome').appendChild(b);b.click();b.remove();}", '/webapp/hoc-homnay')
        page.wait_for_timeout(5000)
        fr = next(f for f in page.frames if 'hoc_homnay' in f.url)
        fr.click('button.tab[data-view=create]'); page.wait_for_timeout(500)
        fr.click('#start')
        for i in range(40):
            page.wait_for_timeout(1500)
            st = fr.inner_text('#status') if fr.query_selector('#status') else ''
            if 'lỗi' in st.lower() or 'hiển thị' in st or 'xong' in st.lower() or 'hoàn tất' in st.lower(): break
        page.wait_for_timeout(3000)
        print('STATUS:', fr.inner_text('#status')[:500])
        print('LESSON shown:', fr.evaluate("!!document.querySelector('.lesson.show')"), fr.inner_text('body')[:600].replace('\n',' | '))
        page.screenshot(path=str(e2e.SHOTS / 'lesson_gen.png'))
        ok = fr.evaluate("!!document.querySelector('.lesson.show')") and '✅' in fr.inner_text('#status')
        print(('✅' if ok else '❌'), 'Học hôm nay: tạo bài mới bằng key của người học và hiển thị bài')
        print('ERRS', errs[:10])
        b.close()


if __name__ == '__main__':
    main()
