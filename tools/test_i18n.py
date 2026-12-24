import json
import re
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
I18N = APP / 'bot' / 'i18n'
sys.path.insert(0, str(APP / 'bot'))

from system import i18n

passed = failed = 0


def check(ok, msg, extra=''):
    global passed, failed
    if ok:
        passed += 1
    else:
        failed += 1
    print(('  ✓ ' if ok else '  ✗ ') + msg + (f'  → {extra}' if not ok and extra != '' else ''))


def load(code, ns):
    p = I18N / code / f'{ns}.json'
    return json.loads(p.read_text(encoding='utf-8')) if p.exists() else None


PH = re.compile(r'\{[a-zA-Z_]\w*\}')
TAG = re.compile(r'</?([a-zA-Z]+)[^>]*>')


def shape(v):
    s = json.dumps(v, ensure_ascii=False) if isinstance(v, dict) else str(v)
    return sorted(set(PH.findall(s))), sorted(TAG.findall(s)), s.count('[['), s.count('**')


reg = json.loads((I18N / 'registry.json').read_text(encoding='utf-8'))
locs = reg['locales']
codes = [l['code'] for l in locs]
full = [l['code'] for l in locs if l['status'] == 'full']
partial = [l['code'] for l in locs if l['status'] != 'full']

print('Registry')
check(len(codes) == len(set(codes)) == 40, f'40 ngôn ngữ, không trùng mã ({len(codes)})')
check(reg.get('default') == 'en' and reg.get('target') == 'es', 'mặc định English, ngôn ngữ đích là tiếng Tây Ban Nha')
check({c for c in codes if i18n.info(c)['dir'] == 'rtl'} == {'ar', 'he', 'fa', 'ur'}, 'RTL đúng 4 ngôn ngữ: ar, he, fa, ur')
check(set(full) == {'vi', 'en', 'es', 'pt-BR', 'fr', 'de', 'it', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'id', 'th', 'tr', 'ru', 'ar', 'hi'}, f'17 ngôn ngữ nhóm 1 đánh dấu full ({len(full)})')
check(all(l['status'] == 'partial' for l in locs if l['code'] in partial) and len(partial) == 23, f'23 ngôn ngữ còn lại đánh dấu partial ({len(partial)})')
check(all(all(f in codes for f in l.get('fallback') or []) for l in locs), 'mọi mã fallback đều có trong registry')
dirs = {p.name for p in I18N.iterdir() if p.is_dir() and p.name != 'l1'}
check(dirs <= set(codes), 'mọi thư mục catalog đều có trong registry (trừ l1/ – hồ sơ tiếng mẹ đẻ)', sorted(dirs - set(codes)))

released, waiting = reg['uiReleased'], [c for c in full if c not in reg['uiReleased']]
check(sorted(released) == sorted(reg['supportReleased']) == ['en', 'es', 'fr', 'pt-BR', 'vi'], 'giao diện và lời giải thích cùng mở en, es, fr, pt-BR, vi', (released, reg['supportReleased']))
CHAT_ONLY = re.compile(r'^bot\.(app_runtime\.text|chat|common|home|language\.settings_text|listening\.cb_menu|review_coach\.prompt_text|roleplay|settings|speaking\.start_picture|writing\.task_text|teacher\.guide_)')
check(json.loads((APP / 'bot' / 'product.json').read_text(encoding='utf-8'))['features']['chat'] is False, 'gia sư chat đang tắt nên chuỗi riêng của nó được phép lùi về English')
print('Bản dịch đang mở (đủ khóa, giữ placeholder / thẻ HTML / nút [[...]] / **)')
OLD = re.compile(r'\bEnglish\b|tiếng Anh\b|IELTS|TOEIC|\bSAT\b|THPT|Engmio|LeoLily|eatbackup|anglais|inglés|inglês|6[ .]?000')
for ns in ('app', 'bot'):
    vi, en = load('vi', ns), load('en', ns)
    for code in released + waiting:
        cat = load(code, ns)
        missing, extra = sorted(k for k in set(vi) - set(cat) if not CHAT_ONLY.match(k)), sorted(set(cat) - set(vi))
        bad = [k for k in vi if k in cat and shape(cat[k])[0] != shape(vi[k])[0]]
        empty = [k for k, v in cat.items() if not str(v).strip()]
        check(not missing and not extra and not bad and not empty, f'{code}/{ns}: {len(cat)} khóa', f'thiếu {missing[:3]} thừa {extra[:3]} lệch {bad[:3]} rỗng {empty[:3]}')
leak = [f'{c}:{k}' for c in released if c != 'vi' for k, v in load(c, 'app').items() if k.startswith('vz.') and re.search('[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]', str(v))]
check(not leak, 'các bản khác không lẫn tiếng Việt', leak[:5])
www = APP / 'www' / 'i18n'
if www.exists():
    check(sorted(p.name for p in www.iterdir() if p.is_dir()) == sorted(released), 'www/ chỉ có bản dịch đang mở')
    old = [f'{c}:{k}' for c in released for k, v in json.loads((www / c / 'app.json').read_text(encoding='utf-8')).items() if OLD.search(str(v))]
    check(not old, 'chữ hiện trong app không nhắc môn tiếng Anh, đề thi hay tên app cũ', old[:8])
print('Bản dịch chờ mở')
for code in waiting + partial:
    check(not load(code, 'app') or i18n.chain(code)[-1] == 'en', f'{code}: có đường lùi về English')

print('Python: nhận diện mã ngôn ngữ')
for tag, want in [('vi-VN', 'vi'), ('fr-FR', 'fr'), ('ja-JP', 'ja'), ('ko-KR', 'ko'), ('de-DE', 'de'), ('es-ES', 'es'), ('pt-BR', 'pt-BR'), ('pt', 'pt-BR'),
                  ('pt-PT', 'pt-PT'), ('zh-TW', 'zh-Hant'), ('zh_HK', 'zh-Hant'), ('zh-CN', 'zh-Hans'), ('zh', 'zh-Hans'), ('iw', 'he'), ('nb', 'no'), ('en-AU', 'en'), ('xx-YY', None), ('', None)]:
    check(i18n.match(tag) == want, f'{tag!r} → {want}', i18n.match(tag))
check(i18n.chain('pt-PT') == ['pt-PT', 'pt-BR', 'en'], 'chuỗi fallback pt-PT → pt-BR → en', i18n.chain('pt-PT'))

print('Python: cùng hợp đồng ngôn ngữ với JS')
for case in json.loads((APP / 'tools' / 'fixtures' / 'language_cases.json').read_text(encoding='utf-8')):
    got = i18n.resolve(case['in'], case.get('released'))
    bad = {k: got.get(k) for k, v in case['out'].items() if got.get(k) != v}
    check(not bad, case['id'], bad)

print('Python: tr(), giao diện tách khỏi ngôn ngữ giải thích')
state = dict(i18n.STATE)
key = 'bot.menu.speaking_menu.bai_noi_moi'
i18n.set_locale('vi', 'es', '', 'es-ES')
check((i18n.ui(), i18n.support(), i18n.native(), i18n.locale()) == ('vi', 'es', None, 'es-ES'), 'bốn lựa chọn lưu riêng')
check(i18n.tr(key) == load('vi', 'bot')[key] and i18n.tr(key, 'en') == load('en', 'bot')[key], 'tr() theo giao diện, ép được ngôn ngữ cụ thể')
check(i18n.tr('bot.khong_co.khoa_nay') == 'bot.khong_co.khoa_nay', 'khóa không có trả lại khóa, không lỗi')
token = i18n.SNAPSHOT.set(i18n.parse_snapshot('{"ui":"en","support":"en","native":"","targetLocale":"es-MX"}'))
check((i18n.ui(), i18n.support(), i18n.locale()) == ('en', 'en', 'es-MX'), 'ảnh chụp ngôn ngữ của một yêu cầu được ưu tiên')
i18n.SNAPSHOT.reset(token)
check((i18n.ui(), i18n.support(), i18n.locale()) == ('vi', 'es', 'es-ES'), 'hết yêu cầu thì trở lại lựa chọn chung')
check(i18n.parse_snapshot('{hỏng') is None and i18n.parse_snapshot('[1]') is None, 'ảnh chụp hỏng bị bỏ qua')

print('Python: giá trị trong CSDL hiển thị theo ngôn ngữ')
i18n.set_locale('en')
check(i18n.enum_label('goal', 'Giao tiếp') == load('en', 'bot')['bot.enum.goal.conversation'], 'mục tiêu lưu sẵn hiện theo giao diện')
check(i18n.stored_enum('goal', 'conversation') == 'Giao tiếp' and i18n.enum_label('goal', 'Mục tiêu tự đặt') == 'Mục tiêu tự đặt', 'giá trị lưu không đổi, chữ người dùng tự gõ giữ nguyên')
check('exam' not in i18n.LEGACY_ENUMS['goal'].values(), 'không còn mục tiêu thi cử')
miss = [(c, f'bot.enum.{k}.{v}') for c in released for k in ('goal', 'correction') for v in set(i18n.LEGACY_ENUMS[k].values()) if f'bot.enum.{k}.{v}' not in load(c, 'bot')]
check(not miss, 'nhãn mục tiêu và cách sửa có đủ', miss[:3])
lz = i18n.ltr(key)
first = str(lz)
p = i18n.packed(title=i18n.ltr('bot.learning_hub.plan_summary.tong_khoang_phut_cho_muc_tieu', used=15, budget=20))
i18n.set_locale('vi')
check(first == load('en', 'bot')[key] and str(lz) == load('vi', 'bot')[key], 'LazyText đổi theo giao diện')
again = i18n.unpack(p['title'])
check('15' in again and '20' in again and again == i18n.tr('bot.learning_hub.plan_summary.tong_khoang_phut_cho_muc_tieu', used=15, budget=20), 'kế hoạch đã lưu đổi theo ngôn ngữ mới, giữ số liệu')
check(i18n.unpack('rác', 'mặc định') == 'mặc định', 'dữ liệu hỏng trả giá trị mặc định')

print('Số nhiều (CLDR)')
check([i18n.plural_category(n, 'ru') for n in (1, 3, 5, 11, 21)] == ['one', 'few', 'many', 'many', 'one'], 'ru: 1 one, 3 few, 5 many, 11 many, 21 one')
check([i18n.plural_category(n, 'ar') for n in (0, 1, 2, 5, 11, 100)] == ['zero', 'one', 'two', 'few', 'many', 'other'], 'ar: zero/one/two/few/many/other')
check(i18n.plural_category(5, 'ja') == 'other' and i18n.plural_category(1, 'en') == 'one' and i18n.plural_category(0, 'fr') == 'one', 'ja other, en 1 one, fr 0 one')

i18n.STATE.clear()
i18n.STATE.update(state)

prefixes = tuple(re.findall(r"'([^']+)'", re.search(r'^PY_APP_PREFIXES = \((.*)\)$', (APP / 'tools' / 'build.py').read_text(encoding='utf-8'), re.M).group(1)))
used = set()
for f in (APP / 'bot').rglob('*.py'):
    src = f.read_text(encoding='utf-8')
    used |= set(re.findall(r"tr\('([^']+)', _ns='app'", src))
    if "_ns='app', **v" in src:
        used |= set(re.findall(r"\b_t\('([^']+)'", src))
outside = sorted(k for k in used if not k.startswith(prefixes))
missing = sorted(k for k in used if not k.endswith(('_', '.')) and k not in load('vi', 'app'))
check(used and not outside and not missing, 'khóa app mà Python dùng đều được build.py đóng vào bot.zip', outside + missing)
print('data-i18n / data-i18n-attr gán chữ thuần: bản dịch không chứa &amp; hay thẻ HTML')
plain = set()
for f in [*(APP / 'src').glob('*.html'), *(APP / 'bot' / 'webapp').rglob('*.html'), *(APP / 'src').glob('*.js'), *(APP / 'bot' / 'webapp').rglob('*.js')]:
    src = f.read_text(encoding='utf-8')
    plain |= set(re.findall(r'data-i18n="([\w.\-]+)"', src))
    plain |= {pair.split(':', 1)[1].strip() for attr in re.findall(r'data-i18n-attr="([^"$]+)"', src) for pair in attr.split(';') if ':' in pair}
markup = re.compile(r'&(?:\w+|#\d+);|</?[a-z]+[^>]*>')
broken = sorted(f'{code}:{k}' for code in released for k, v in load(code, 'app').items() if k in plain and isinstance(v, str) and markup.search(v))
check(plain and not broken, f'{len(plain)} khóa hiển thị chữ thuần ở {len(released)} ngôn ngữ', broken[:5])
double = [f.name for f in [*(APP / 'src').glob('*.html'), *(APP / 'bot' / 'webapp').rglob('*.html')] if re.search(r'&amp;(?:amp|lt|gt|quot);', f.read_text(encoding='utf-8'))]
check(not double, 'không có thực thể HTML bị mã hóa hai lần trong trang', double)

print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
