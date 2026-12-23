#!/usr/bin/env python3
import json
import re
import sys
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(APP / 'bot'), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
from system import i18n, language

passed = failed = 0


def check(ok, msg, extra=''):
    global passed, failed
    passed += bool(ok)
    failed += not ok
    print(('  ✓ ' if ok else '  ✗ ') + msg + (f'  → {extra}' if not ok and extra != '' else ''))


A1 = {'level': 'A1', 'language_support': 'support'}
print('Bối cảnh ngôn ngữ')
i18n.set_locale('en', 'vi', 'vi', 'es-ES')
c = language.language_context(A1)
check((c['ui'], c['support'], c['native'], c['target'], c['target_locale'], c['plural_you']) == ('en', 'vi', 'vi', 'es', 'es-ES', 'vosotros'), 'giao diện, giải thích, tiếng mẹ đẻ, đích và vùng tách riêng', c)
check(c['target_voices'] == ['es-ES'] and not c['support_is_target'], 'giọng đọc theo vùng')
i18n.set_locale('vi', 'es', '', 'es-MX')
c = language.language_context(A1)
check(c['support_is_target'] and c['plural_you'] == 'ustedes' and c['native'] is None and c['l1_profile']['generic'], 'học hoàn toàn bằng tiếng Tây Ban Nha, không đoán tiếng mẹ đẻ')
check(language.mode({'level': 'A2'}) == 'support' and language.mode({'level': 'B1'}) == 'balanced' and language.mode({'level': 'C1'}) == 'immersion' and language.mode({'level': 'A1', 'language_support': 'immersion'}) == 'immersion', 'mức dùng tiếng Tây Ban Nha theo trình độ hoặc theo lựa chọn')
check(language.SUPPORT_SHARE == {'A1': 85, 'A2': 65, 'B1': 40, 'B2': 20, 'C1': 5, 'C2': 0}, 'tỉ lệ ngôn ngữ giải thích theo trình độ giữ nguyên')

print('Lời dặn cho AI')
blocks = {}
for sup, native, region in (('vi', 'vi', 'es-MX'), ('en', '', 'es-ES'), ('es', 'fr', 'es-ES')):
    i18n.set_locale('en', sup, native, region)
    blocks[sup] = b = language.prompt_block(language.language_context(A1))
    check('Spanish' in b and 'Target language: English' not in b and 'English learner' not in b, f'giải thích {sup}: dạy tiếng Tây Ban Nha', b[:300])
    check(('Mexico' if region == 'es-MX' else 'Spain') in b, f'giải thích {sup}: đúng vùng {region}')
check('Vietnamese' in blocks['vi'] and 'Vietnamese' not in blocks['en'] and 'Vietnamese' not in blocks['es'], 'không lẫn ngôn ngữ của người học khác')
check(len(set(blocks.values())) == 3, 'ba bối cảnh cho ba lời dặn khác nhau')
i18n.set_locale('vi', 'vi', '', 'es-MX')
a = language.bank_key('grammar')
i18n.set_locale('vi', 'vi', '', 'es-ES')
b = language.bank_key('grammar')
i18n.set_locale('vi', 'en', '', 'es-ES')
check(len({a, b, language.bank_key('grammar')}) == 3, 'kho câu hỏi tách theo ngôn ngữ giải thích và vùng', (a, b))

from system import image
image.generate = lambda prompt, *a, **k: prompt
drawn = image.make_image_prompt('Two friends order coffee.', 'A1')
check('Spanish-learning' in drawn and 'describe in Spanish' in drawn, 'lời dặn vẽ tranh cho bài nói: học và tả bằng tiếng Tây Ban Nha', drawn[:200])
OLD = re.compile(r'learn(?:ing|ers? of)? English|English[- ](?:learn|tutor|teacher|conversation|grammar)|describe in English|teach(?:ing)? English')
VOICE_OF_ENGLISH_SUPPORT = {'bot/system/i18n.py', 'bot/system/tts.py', 'src/i18n.js'}
sources = [*(APP / 'bot' / 'system').rglob('*.py'), *(APP / 'bot' / 'system').rglob('*.txt'), *(APP / 'bot' / 'webapp').glob('*.js'), *(APP / 'src').glob('*.js'), *(APP / 'android/app/src/main/java').rglob('*.java')]
kept = {str(f.relative_to(APP)): m.group(0) for f in sources if (m := OLD.search(f.read_text(encoding='utf-8')))}
voiced = {str(f.relative_to(APP)) for f in sources if re.search(r'\ben[-_](?:US|GB)\b', f.read_text(encoding='utf-8'))}
check(not kept, 'mã đang chạy không còn lời dặn dạy tiếng Anh', kept)
check(voiced <= VOICE_OF_ENGLISH_SUPPORT, 'giọng tiếng Anh chỉ dùng để đọc lời giải thích tiếng Anh', voiced)

print('Hồ sơ tiếng mẹ đẻ')
files = sorted(p.stem for p in (APP / 'bot' / 'i18n' / 'l1').glob('*.json'))
check(files == ['en', 'fr', 'pt-BR', 'vi'], 'bốn hồ sơ đã viết lại cho người học tiếng Tây Ban Nha', files)
for code in files:
    d = json.loads((APP / 'bot' / 'i18n' / 'l1' / f'{code}.json').read_text(encoding='utf-8'))
    text = json.dumps(d, ensure_ascii=False)
    check(d['code'] == code and len(d['grammar']) >= 4 and len(d['pronunciation']) >= 2 and ('Spanish' in text or 'estar' in text), f'{code}: có điểm ngữ pháp và phát âm của tiếng Tây Ban Nha')
    check(not any(x in text for x in ('third person -s', '/θ/ as in think', 'final /s/ in "goes"', 'Nice to meet you')), f'{code}: không còn lỗi riêng của người học tiếng Anh')
i18n.set_locale('vi', 'vi', 'nl', 'es-MX')
check(language.language_context(A1)['l1_profile']['generic'], 'tiếng mẹ đẻ chưa có hồ sơ thì dùng hồ sơ trung tính, không bịa lỗi')

print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
