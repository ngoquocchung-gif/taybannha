#!/usr/bin/env python3
import json
import re
import subprocess
import sys
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(APP / 'bot'), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))

passed = failed = 0


def check(ok, msg, extra=''):
    global passed, failed
    if ok:
        passed += 1
    else:
        failed += 1
    print(('  ✓ ' if ok else '  ✗ ') + msg + (f'  → {extra}' if not ok and extra != '' else ''))


from system import i18n, language, live_teacher as lt, teacher, teacher_memory as tm, lesson_factory, practice_web
from commands import quiz as quiz_cmd, writing as writing_cmd, chat as chat_cmd

STATE = dict(i18n.STATE)
GROUP1 = ['vi', 'en', 'es', 'pt-BR', 'fr', 'de', 'it', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'id', 'th', 'tr', 'ru', 'ar', 'hi']
VI_CHARS = re.compile('[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]')

SNAP = {'first_name': 'Chung', 'profile': {'level': 'A1', 'language_support': 'support'}, 'skills': {}, 'due_counts': {}}
lt.tm.learner_snapshot = lambda *a, **k: dict(SNAP)
lt.teacher.learning_priorities = lambda *a, **k: []
lt.teacher.evaluate = lambda *a, **k: {}
for fn in ('_render_memory', '_render_last_session'):
    setattr(lt, fn, lambda snap, lines: None)

DESC = {'level': 'A2', 'open_context': False, 'place': 'Coffee shop', 'place_category_label': 'Food & drink',
        'situation': 'Ordering a drink', 'situation_context': 'At the counter', 'theme': 'ordering politely', 'level_guidance': 'simple'}
GRAMMAR = {'conversation_topic': {'title': 'Present perfect', 'kind': 'grammar', 'structure': 'have + V3', 'level': 'B1',
                                  'phrases': ['I have been to Paris.'], 'mistakes': ['I have seen him yesterday → I saw him yesterday']}}
STUDENT = {'level': 'A2', 'goal': 'Giao tiếp', 'correction_mode': 'Nhẹ nhàng', 'language_support': 'support',
           'teacher_style': 'Friendly Teacher', 'target_level': 'B1'}


def prompts_for(ui, support=None):
    i18n.set_locale(ui, support)
    return {
        'live': lt.build_system_instruction(1, 'teacher_live', client_context={'live_level': 'A1', **GRAMMAR}),
        'text': lt.build_system_instruction(1, 'teacher_text'),
        'level': lt.level_rule('A1'),
        'opening': lt.opening_text('A1'),
        'lesson': lesson_factory._prompt(dict(DESC), ''),
        'writing': practice_web._writing_prompt(dict(STUDENT), {'prompt_en': 'Write an email to a friend.'}, 'I go to school yesterday.', None),
        'quiz': quiz_cmd._question_prompt('A2', 'grammar', 6),
        'chat': chat_cmd._conversation_prompt(dict(STUDENT)),
        'feedback': language.feedback_prompt(STUDENT),
        'grammar': lt.topic_rule(GRAMMAR),
    }


print('language_context(student) – một hàm dùng chung cho mọi prompt')
i18n.set_locale('fr')
ctx = language.language_context(STUDENT)
check({'ui', 'support', 'support_name_en', 'mode', 'l1_profile'} <= set(ctx), 'trả về ui, support, support_name_en, mode, l1_profile', sorted(ctx))
check(ctx['ui'] == 'fr' and ctx['support'] == 'fr' and ctx['support_name_en'] == 'French' and ctx['mode'] == 'support' and ctx['target'] == 'en',
      'fr: giao diện French, giải thích French, chế độ support, đích English')
i18n.set_locale('ja', 'en')
ctx = language.language_context(STUDENT)
check(ctx['ui'] == 'ja' and ctx['support'] == 'en' and ctx['l1_profile']['code'] == 'en', 'ja + en: tách riêng giao diện và ngôn ngữ giải thích')
check(language.mode({'explanation_language': 'en'}) == 'immersion' and language.mode({'language_support': 'balanced'}) == 'balanced',
      'chế độ cũ (explanation_language=en → immersion, language_support) vẫn đọc đúng')
check(language.SUPPORT_SHARE == {'A1': 85, 'A2': 65, 'B1': 40, 'B2': 20, 'C1': 5, 'C2': 0} and lt.LIVE_VI_SHARE is language.SUPPORT_SHARE,
      'tỉ lệ A1 85 % → C2 0 % giữ nguyên, LIVE_VI_SHARE (khóa cũ) = % ngôn ngữ giải thích')
check(language.bank_key('grammar') == 'grammar@en' and (i18n.set_locale('vi') and language.bank_key('grammar')) == 'grammar',
      'kho câu hỏi Quiz tách theo ngôn ngữ giải thích (vi giữ khóa cũ)')
check(tm.ERROR_ALIASES.get('l1_interference') == 'vietnamese_interference', 'lỗi "l1_interference" lưu vào loại cũ vietnamese_interference (không đổi dữ liệu)')

print('Hồ sơ tiếng mẹ đẻ bot/i18n/l1/<lang>.json')
L1 = APP / 'bot' / 'i18n' / 'l1'
files = sorted(p.stem for p in L1.glob('*.json'))
check(files == sorted(GROUP1), f'đủ 17 ngôn ngữ nhóm 1 ({len(files)})', sorted(set(GROUP1) ^ set(files)))
for code in GROUP1:
    d = json.loads((L1 / f'{code}.json').read_text(encoding='utf-8'))
    ex = d.get('level_examples') or {}
    ok = (d.get('code') == code and d.get('register') and set(ex) == {'A1', 'A2', 'B1', 'B2'} and "'Nice to meet you" in ex['A1']
          and "'went'" in ex['B1'] and set(d.get('causes') or {}) >= {'interference', 'tense', 'article', 'pronunciation'})
    ok = ok and (code == 'en' or (len(d['grammar']) >= 4 and len(d['pronunciation']) >= 4))
    ok = ok and (code == 'vi' or not any(VI_CHARS.search(json.dumps(v, ensure_ascii=False)) for v in d.values()))
    check(ok, f'{code}: đủ trường, ≥ 4 điểm ngữ pháp/phát âm, lượt mẫu A1–B2 giữ câu tiếng Anh, không lẫn tiếng Việt')
i18n.set_locale('nl')
p = language.language_context()['l1_profile']
check(p['generic'] and not p['grammar'] and p['language_en'] == 'Dutch', 'ngôn ngữ nhóm 2 (nl): hồ sơ trung tính, không bịa lỗi điển hình')
i18n.set_locale('pt-PT')
p = language.language_context()['l1_profile']
check(not p['generic'] and p['grammar'] and not p['register'] and not p['level_examples'], 'pt-PT: dùng lỗi điển hình của pt-BR nhưng không lấy giọng văn Brazil')

print('Test 3 – giao diện French, giải thích French, đích English')
P = prompts_for('fr')
check('FRENCH IS YOUR MAIN LANGUAGE' in P['level'] and 'about 85%' in P['level'] and 'Bonjour' in P['level'], 'Live A1: tiếng Pháp là ngôn ngữ chính ~85 %, lượt mẫu bằng tiếng Pháp')
check('Target language: English' in P['live'] and 'Explanation language: French' in P['live'] and '"tu"' in P['live'],
      'lời dặn Live: đích English, giải thích French, xưng "tu"')
check('Never say two English sentences in a row' in P['live'] and 'Example sentences and practice items are always in English' in P['live'],
      'thực hành vẫn bằng tiếng Anh')
check('write their content in French' in P['text'] and 'fields ending in "_vi"' in P['text'], 'kênh chữ: các trường *_vi viết bằng tiếng Pháp')
check('French-speaking learners' in P['lesson'] and 'meaning_vi (meaning in French)' in P['lesson'] and 'explanation in French' in P['lesson'],
      'tạo bài: nghĩa và giải thích bằng tiếng Pháp')
check('explanations in French' in P['writing'] and 'concise feedback in French' in P['writing'] and 'everyday communication' in P['writing'],
      'chấm viết: nhận xét tiếng Pháp, mục tiêu đã dịch từ giá trị CSDL cũ')
check('written in French' in P['quiz'] and 'explain mistakes briefly in French' in P['feedback'], 'quiz và phản hồi nói: giải thích tiếng Pháp')
leak = [k for k, v in P.items() if 'Vietnam' in v or VI_CHARS.search(v)]
check(not leak, 'không prompt nào còn "Vietnamese" hay chữ tiếng Việt', leak)

print('Test 4 – giao diện Japanese, giải thích English (không tự chuyển sang tiếng Nhật)')
P = prompts_for('ja', 'en')
check('whole session is in English' in P['level'] and 'Never use another language' in P['level'] and 'JAPANESE' not in P['level'],
      'Live: toàn bộ bằng tiếng Anh, mức độ quyết định độ đơn giản')
check('English only' in P['opening'] or 'English' in P['opening'] and 'Japanese' not in P['opening'], 'câu mở đầu: tiếng Anh', P['opening'])
check('Explanation language: English' in P['live'] and 'The app interface is in Japanese' in P['live'] and 'Explanations stay in English' in P['live'],
      'lời dặn: giải thích English, giao diện Japanese chỉ là nút bấm')
check('first language is unknown' in P['grammar'] and 'translate a short' not in P['grammar'], 'bài ngữ pháp: không giả định tiếng mẹ đẻ, không dịch từ tiếng Nhật')
check('learners who want explanations in simple English' in P['lesson'] and 'write their content in simple English' in P['lesson'],
      'tạo bài: phần *_vi viết bằng tiếng Anh đơn giản')
jp = {k: [ln for ln in v.splitlines() if 'Japanese' in ln] for k, v in P.items()}
check(all(all('interface' in ln for ln in lines) for lines in jp.values()), 'chữ "Japanese" chỉ xuất hiện ở dòng giao diện', {k: v for k, v in jp.items() if v})
check(not any('Vietnam' in v or VI_CHARS.search(v) for v in P.values()), 'không lẫn tiếng Việt')

print('Test 5 – cùng một bài cho người Việt / Pháp / Nhật / Hàn / Tây Ban Nha')
MARK = {'vi': ('Vietnamese', 'Final consonants', 'no articles', 'mở/tắt đèn', '"cô"'),
        'fr': ('French', 'passé composé', 'actuellement', 'silent in French', 'Bonjour'),
        'ja': ('Japanese', 'katakana', '/l/ and /r/', 'です・ます', 'こんにちは'),
        'ko': ('Korean', 'Konglish', 'ㄹ', '해요체', '안녕하세요'),
        'es': ('Spanish', 'embarazada', 'tener', 'espeak', '¡Hola')}
ALL = {}
for code, marks in MARK.items():
    P = prompts_for(code)
    ALL[code] = P
    blob = P['live'] + P['lesson'] + P['writing']
    missing = [m for m in marks if m not in blob]
    check(not missing, f'{code}: giải thích bằng {marks[0]} + lỗi điển hình và cách xưng hô riêng', missing)
    others = [n for c, (n, *_) in MARK.items() if c != code and f'{n}-speaking' in blob or (c != code and f'Explanation language: {n}' in blob)]
    check(not others, f'{code}: không lẫn ngôn ngữ của người học khác', others)


def body(text):
    return {ln.strip() for ln in text.splitlines()[3:] if ln.strip()}


codes = list(MARK)
for i, a in enumerate(codes):
    for b in codes[i + 1:]:
        la, lb = body(ALL[a]['live']), body(ALL[b]['live'])
        diff = la ^ lb
        notes_a = {ln for ln in la if ln.startswith('* ')}
        notes_b = {ln for ln in lb if ln.startswith('* ')}
        ok = len(diff) >= 20 and notes_a and notes_b and not (notes_a & notes_b)
        check(ok, f'{a} ↔ {b}: khác thực chất (≥ 20 dòng khác ngoài câu chào, lỗi điển hình không trùng)', f'{len(diff)} dòng khác')
steps = {c: [ln for ln in ALL[c]['grammar'].splitlines() if ln.strip().startswith('4.')][0] for c in codes}
check(len(set(steps.values())) == len(codes), 'bước 4 bài ngữ pháp (lỗi điển hình) khác nhau theo tiếng mẹ đẻ')
check(ALL['vi']['level'].count('Chào em') == 1 and ALL['es']['level'].count('¡Hola') == 1, 'lượt mẫu A1 đúng ngôn ngữ (vi giữ nguyên câu cũ)')

print('Bối cảnh giáo viên cho WebApp (vip.html)')
i18n.set_locale('ko')
c = teacher.build_context(dict(STUDENT))
check(c['support_lang'] == 'ko' and 'Korean' in c['language_block'] and 'Korean' in c['guidance_en'] and 'Korean' in c['teaching_language_en'],
      'build_context: support_lang, language_block, guidance_en theo ngôn ngữ giải thích')
check(c['goal_en'] == 'everyday communication' and not VI_CHARS.search(c['guidance_en'] + c['teaching_language_en']),
      'mục tiêu và hướng dẫn dạy cho prompt bằng tiếng Anh trung lập')
i18n.set_locale('vi')
check(language.cause('tense') == 'Vietnamese does not mark tense on the verb' and 'Vietnamese-style' in language.l1_style(),
      'vi: nguyên nhân lỗi giữ như cũ')
i18n.set_locale('de')
check('German' in language.cause('tense') and 'German-style' in language.l1_style(), 'de: nguyên nhân lỗi theo tiếng Đức')

print('WebApp JS (exam_core.js, live_teacher.js, vip.html)')
node = r"""
const vm = require('vm'), fs = require('fs');
const VI = JSON.parse(fs.readFileSync('bot/i18n/vi/app.json', 'utf8'));
const T = (k, v) => String(VI[k] || k).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m));
function run(file, sup, info) {
  const win = { AppI18n: sup ? { t: T, support: () => sup, info: () => info } : null, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, addEventListener() {} };
  const ctx = { window: win, document: {}, navigator: {}, console, setTimeout, clearTimeout };
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(file, 'utf8'), ctx); return win;
}
const out = {};
let w = run('bot/webapp/exam_core.js', 'fr', { english: 'French', native: 'Français' });
out.fr = w.EX.levelGuide('A1'); out.lang = w.EX.lang();
w = run('bot/webapp/exam_core.js', 'en', { english: 'English', native: 'English' });
out.en = w.EX.levelGuide('B2');
w = run('bot/webapp/live_teacher.js', 'vi', { english: 'Vietnamese', native: 'Tiếng Việt' });
out.mixVi = w.LiveLevel.mix('B1'); out.share = w.LiveLevel.LEVELS.map((x) => x.vi);
w = run('bot/webapp/live_teacher.js', 'ja', { english: 'Japanese', native: '日本語' });
out.mixJa = w.LiveLevel.mix('A2');
w = run('bot/webapp/live_teacher.js', 'en', { english: 'English', native: 'English' });
out.mixEn = w.LiveLevel.mix('A1');
console.log(JSON.stringify(out));
"""
try:
    r = json.loads(subprocess.run(['node', '-e', node], cwd=APP, capture_output=True, text=True, check=True).stdout)
    check('very simple French' in r['fr'] and 'Explanation language: French' in r['fr'] and 'Vietnamese' not in r['fr'] and r['lang']['code'] == 'fr',
          'EX.levelGuide: giải thích IELTS/SAT bằng tiếng Pháp, *_vi là tên cũ')
    check('concise English' in r['en'] and 'Vietnamese' not in r['en'], 'EX.levelGuide: ngôn ngữ giải thích English')
    check(r['mixVi'] == '🇻🇳 40% tiếng Việt · 🇬🇧 60% tiếng Anh' and r['share'] == [85, 65, 40, 20, 5, 0],
          'LiveLevel: người Việt giữ nguyên hiển thị, LEVELS[].vi giữ khóa cũ')
    check('65% 日本語' in r['mixJa'] and 'tiếng Việt' not in r['mixJa'] and r['mixEn'] == '🇬🇧 100% English',
          'LiveLevel.mix: % theo ngôn ngữ giải thích (ja), English → 100 % English')
except Exception as exc:
    check(False, f'chạy JS lỗi: {exc!r}')

vip = (APP / 'bot' / 'webapp' / 'vip.html').read_text(encoding='utf-8')
teach = vip[vip.index('function teacherSystem(){'):vip.index('function renderTeacherChoices(')]
check('const SUP=()=>' in vip and '${p.language_block||' in teach and 'support_lang(string' in teach and 'Vietnam' not in teach and not VI_CHARS.search(teach),
      'vip.html: prompt Buổi học 1–1 viết bằng tiếng Anh, theo ngôn ngữ giải thích, trả support_lang')
for fn in ('function tutorPrompt(', "$('chatSend').onclick", "$('speakNew').onclick", 'function levelTeachingGuide(', 'function levelCreationGuide('):
    seg = vip[vip.index(fn):vip.index('\n', vip.index(fn))]
    check('Vietnam' not in seg and 'SL()' in seg, f'vip.html {fn.strip("$(").split("(")[0] or fn}: không gắn cứng tiếng Việt')

i18n.STATE.clear()
i18n.STATE.update(STATE)
print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
