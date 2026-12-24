#!/usr/bin/env python3
import hashlib
import io
import json
import os
import re
import shutil
import sys
import time
import zipfile
from html import escape
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1] if len(sys.argv) > 1 else os.environ.get('BOT_SRC', APP / 'bot')).resolve()
WWW = APP / 'www'
PYO = APP / 'vendor' / 'pyodide'
PYODIDE_FILES = [
    'pyodide.js', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json', 'package.json',
    'sqlite3-1.0.0-cp313-cp313-pyemscripten_2025_0_wasm32.whl',
    'requests-2.32.4-py3-none-any.whl', 'urllib3-2.5.0-py3-none-any.whl',
    'certifi-2026.1.4-py3-none-any.whl', 'idna-3.10-py3-none-any.whl', 'charset_normalizer-3.4.4-py3-none-any.whl',
    'pillow-11.3.0-cp313-cp313-pyemscripten_2025_0_wasm32.whl', 'pyodide_http-0.2.2-py3-none-any.whl',
]
PRODUCT = json.loads((APP / 'bot' / 'product.json').read_text(encoding='utf-8'))
FEATURES = PRODUCT['features']


def ready_levels(levels, stage, unreviewed=False):
    return [x for x in levels if x['reviewed'] or stage == 'internal' or unreviewed]


if not ready_levels(json.loads((APP / 'bot' / 'content' / 'es' / 'course.json').read_text(encoding='utf-8'))['levels'], PRODUCT['stage'], PRODUCT['showUnreviewedCourse']):
    FEATURES['course'] = False
FEATURE_FILES = {
    'vocab': ('palabras',),
    'career': ('trabajo',),
    'course': ('camino',),
    'teacher': ('profesor.', 'live_teacher.js', 'leo_', 'lily_'),
    'interpreter': ('interprete.', 'interpreter_facts.js', 'live_interpreter.js'),
    'ai_lessons': ('crear.', 'vip_lesson_core.js'),
    'community': ('community_lib.js', 'comunidad.'),
    'speaking': ('speaking.',),
    'listening': ('listening.',),
    'writing': ('writing.',),
    'quiz': ('quiz.',),
    'chat': ('api-key.html',),
    'lessons': ('leccion.',),
    'practice': ('practica.html', 'practice_es.js', 'sonidos.'),
    'grammar': ('grammar.',),
}
SHARED_FILES = {('exam_core.js', 'exam.css', 'practice_core.js', 'practice.css'): ('speaking', 'listening', 'writing', 'quiz'),
                ('live_call.js', 'live.css'): ('teacher', 'interpreter'), ('lesson_view.', 'lesson_files.js', 'lesson_voice.js', 'lesson_player.js'): ('lessons', 'ai_lessons')}
HIDDEN_FILES = (tuple(prefix for feature, files in FEATURE_FILES.items() if FEATURES.get(feature) is not True for prefix in files)
                + tuple(prefix for files, users in SHARED_FILES.items() if not any(FEATURES.get(f) is True for f in users) for prefix in files))
PY_SKIP_DIRS = {'__pycache__', 'tests', 'tools', 'logs', 'temp', '.git', 'data', 'vozneli_data'}
PY_APP_PREFIXES = ('pw.', 'wp.', 'sp.', 'wr.', 'qz.', 'app.app_keys.ban')
WEB_BOT_PREFIXES = ('bot.situations.',)

ROUTE_MAP = {
    'api-key': 'api-key.html', 'interprete': 'interprete.html',
    'crear': 'crear.html', 'comunidad': 'comunidad.html', 'palabras': 'palabras.html',
    'live-interpreter.js': 'live_interpreter.js',
    'live-teacher.js': 'live_teacher.js', 'vip-lesson-core.js': 'vip_lesson_core.js',
    'lesson-view.js': 'lesson_view.js', 'lesson-view.css': 'lesson_view.css',
    'grammar': 'grammar.html', 'trabajo': 'trabajo.html', 'camino': 'camino.html',
    'speaking': 'speaking.html', 'listening': 'listening.html', 'writing': 'writing.html', 'quiz': 'quiz.html',
}
ROUTE_RX = re.compile(r"(['\"`])/webapp/(" + '|'.join(sorted((re.escape(k) for k in ROUTE_MAP), key=len, reverse=True)) + r")(?=['\"`?#])")


def log(*a):
    print('[build]', *a)


def brand(text):
    return (text.replace('__APP_NAME__', PRODUCT['name']).replace('__APP_ID__', PRODUCT['applicationId'])
                .replace('__APP_FILE__', PRODUCT['productId']))


def shipped(rel):
    return not rel.startswith(HIDDEN_FILES)


def patch_page(text, depth):
    text = ROUTE_RX.sub(lambda m: m.group(1) + '/webapp/' + ROUTE_MAP[m.group(2)], text)
    shim = '<script src="' + ('../' * depth) + 'inpage.js"></script>'
    m = re.search(r'<head[^>]*>', text, re.I)
    if m:
        text = text[:m.end()] + shim + text[m.end():]
    else:
        text = shim + text
    return text


def patch_js(text):
    return ROUTE_RX.sub(lambda m: m.group(1) + '/webapp/' + ROUTE_MAP[m.group(2)], text)


JS_PATCHES = {}


THEMED = {'api-key.html': 'light'}


def strict_patches():
    env = os.environ.get
    return env('STRICT_PATCHES', '').strip().lower() in ('1', 'true', 'yes', 'on') or env('CI', '').strip().lower() == 'true'


class PatchError(RuntimeError):
    pass


PATCH_MISSES = []


def apply_patches(text, patches, rel_name):
    for old, new in patches:
        if old in text:
            text = text.replace(old, new, 1)
        else:
            PATCH_MISSES.append(rel_name)
            if strict_patches():
                raise PatchError(f'không vá được {rel_name} (STRICT_PATCHES/CI): đoạn mã gốc đã thay đổi: {old[:80]!r}')
            log('WARN: không vá được', rel_name)
    return text


def add_theme(text, rel):
    kind = THEMED.get(rel.as_posix())
    up = '../' * (len(rel.parts) - 1)
    link = ''
    if kind:
        link = (f'<link rel="stylesheet" href="{"../" * len(rel.parts)}tokens.css">'
                f'<link rel="stylesheet" href="{up}app-theme-{kind}.css">')
    link += f'<link rel="stylesheet" href="{up}app-ui.css">'
    i = text.lower().rfind('</head>')
    return text[:i] + link + text[i:] if i >= 0 else text + link


def build_webapp():
    src = SRC / 'webapp'
    dst = WWW / 'webapp'
    n = 0
    for p in src.rglob('*'):
        rel = p.relative_to(src)
        if p.is_dir() or '__pycache__' in rel.parts or not shipped(rel.as_posix()):
            continue
        out = dst / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        if p.name == 'vip_gate.html':
            continue
        if p.suffix == '.html':
            out.write_text(brand(add_theme(patch_page(p.read_text(encoding='utf-8'), len(rel.parts)), rel)), encoding='utf-8')
            n += 1
        elif p.suffix == '.js':
            text = apply_patches(patch_js(p.read_text(encoding='utf-8')), JS_PATCHES.get(rel.as_posix(), []), rel.as_posix())
            out.write_text(brand(text), encoding='utf-8')
        else:
            shutil.copy2(p, out)
    log('webapp pages patched:', n)


SECRET_ENV = re.compile(r'^(GEMINI_KEY|GEMINI_API_KEY|GOOGLE_API_KEY|GROQ_API_KEY|CLOUDFLARE_API_TOKEN|CLOUDFLARE_ACCOUNT_ID|WEBHOOK_SECRET|SECRET|.*_(TOKEN|SECRET|PASSWORD|API_KEY|CHECKSUM_KEY)(_\d+)?$)', re.I)


def scrub_env(text):
    out, gone = [], []
    for line in text.splitlines():
        m = re.match(r'^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$', line)
        if m and SECRET_ENV.match(m.group(1)) and m.group(2).strip().strip('"\''):
            gone.append(m.group(1))
            line = f'{m.group(1)}='
        out.append(line)
    return '\n'.join(out) + '\n', gone


def shipped_text():
    return '\n'.join(p.read_text(encoding='utf-8') for p in WWW.rglob('*') if p.suffix in ('.js', '.html') and 'vendor' not in p.parts)


PENDING_KEYS = (('vocab', re.compile(r'6000|v6_sheet|app\.hubs')), ('ai_lessons', re.compile(r'cloudflare|_cf_|khong_bat_buoc_mien_phi_qua')), ('pro', re.compile(r'pro_card_html')))


def shipped_keys(cat, text):
    pending = [rx for feature, rx in PENDING_KEYS if FEATURES.get(feature) is not True]
    dynamic = tuple(set(re.findall(r"['\"`]((?:[a-z][a-z_0-9]*\.)+[a-z_0-9]*)['\"`]\s*\+", text)) | set(re.findall(r"[`'\"]((?:[a-z][a-z_0-9]*\.)+[a-z_0-9]*)\$\{", text)) | {'vz.'})
    keep = {k: v for k, v in cat.items() if k in text or k.startswith(dynamic)}
    return {k: v for k, v in keep.items() if not any(rx.search(k) for rx in pending)}


def build_i18n():
    src = SRC / 'i18n'
    if not src.exists():
        log('CẢNH BÁO: thiếu bot/i18n → giao diện chỉ có khóa dịch')
        return
    registry = json.loads((src / 'registry.json').read_text(encoding='utf-8'))
    if registry.get('target') != 'es':
        raise PatchError('registry.json: target phải là es')
    text = shipped_text()
    n = 0
    for p in src.rglob('*.json'):
        rel = p.relative_to(src)
        if rel.parts[0] == 'l1' or p.name == 'bot.json' or (len(rel.parts) > 1 and rel.parts[0] not in registry['uiReleased']):
            continue
        out = WWW / 'i18n' / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        cat = json.loads(p.read_text(encoding='utf-8'))
        bot = p.with_name('bot.json')
        if p.name == 'app.json' and bot.exists():
            cat.update({k: v for k, v in json.loads(bot.read_text(encoding='utf-8')).items() if k.startswith(WEB_BOT_PREFIXES) and FEATURES.get('teacher')})
            cat = shipped_keys(cat, text)
        out.write_text(json.dumps(cat, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        n += 1
    log('i18n catalogs:', n)


def build_content():
    sys.path.insert(0, str(SRC))
    from system import es_content
    data = {name: es_content.load(name) for name in ('grading', 'verbs', 'bank', 'grammar', 'sounds')}
    if FEATURES.get('teacher') is True:
        data['topics'] = es_content.load('topics')['topics']
    if FEATURES.get('ai_lessons') is True:
        data['ideas'] = es_content.load('ideas')['ideas']
    data['lessons'] = es_content.lessons()
    if FEATURES.get('vocab') is True:
        plan = es_content.load('vocab')
        (WWW / 'webapp' / 'palabras_data.js').write_text('window.VOCAB=' + json.dumps(plan, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
        for topic in plan['topics']:
            (WWW / 'webapp' / f"palabras_{topic['id']}.json").write_text(json.dumps(es_content.load(f"vocab/{topic['id']}"), ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        for lang in json.loads((SRC / 'i18n' / 'registry.json').read_text(encoding='utf-8'))['supportReleased']:
            for p in sorted((es_content.ROOT / 'l10n' / 'vocab' / lang).glob('*.json')):
                shutil.copyfile(p, WWW / 'webapp' / f'palabras_{p.stem}.{lang}.json')
    if FEATURES.get('course') is True:
        course = es_content.load('course')
        levels = ready_levels(course['levels'], PRODUCT['stage'], PRODUCT['showUnreviewedCourse'])
        (WWW / 'webapp' / 'camino_data.js').write_text('window.COURSE=' + json.dumps(levels, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
    (WWW / 'webapp' / 'es_content.js').write_text('window.ES_CONTENT=' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
    log('nội dung tiếng Tây Ban Nha:', len(data['lessons']), 'bài,', len(data['grammar']['topics']), 'chủ điểm,', len(data['bank']['items']), 'câu')


def build_bot_zip():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for top in ('system', 'commands'):
            for p in sorted((SRC / top).rglob('*')):
                rel = p.relative_to(SRC)
                if p.is_dir() or set(rel.parts) & PY_SKIP_DIRS or p.suffix in ('.pyc',):
                    continue
                z.write(p, 'bot/' + rel.as_posix())
        z.writestr('bot/product.json', json.dumps(PRODUCT, ensure_ascii=False))
        registry = json.loads((SRC / 'i18n' / 'registry.json').read_text(encoding='utf-8'))
        for p in sorted((SRC / 'content' / 'es').rglob('*.json')):
            if p.name != 'course.json' and 'vocab' not in p.parts[-3:-2] and (p.parent.name != 'l10n' or p.stem in registry['supportReleased']):
                z.write(p, 'bot/' + p.relative_to(SRC).as_posix())
        if (SRC / 'models.json').exists():
            z.write(SRC / 'models.json', 'bot/models.json')
        released = registry['uiReleased']
        for p in sorted((SRC / 'i18n').rglob('*.json')) if (SRC / 'i18n').exists() else []:
            rel = p.relative_to(SRC / 'i18n')
            if len(rel.parts) > 1 and rel.parts[0] != 'l1' and rel.parts[0] not in released:
                continue
            if len(rel.parts) == 1 or p.name == 'bot.json' or rel.parts[0] == 'l1':
                z.write(p, 'bot/i18n/' + rel.as_posix())
            elif p.name == 'app.json':
                cat = json.loads(p.read_text(encoding='utf-8'))
                z.writestr('bot/i18n/' + rel.as_posix(),
                           json.dumps({k: v for k, v in cat.items() if k.startswith(PY_APP_PREFIXES)}, ensure_ascii=False))
        env_src = next((SRC / n for n in ('.env.example', 'env.example', 'env.example.txt') if (SRC / n).exists()), None)
        env = env_src.read_text(encoding='utf-8') if env_src else ''
        if not env:
            log('CẢNH BÁO: thiếu bot/env.example → dùng cấu hình mặc định trong code')
        env, scrubbed = scrub_env(env)
        if scrubbed:
            log('ĐÃ XÓA giá trị bí mật khỏi bot/.env trong APK (app phát hành công khai):', ', '.join(scrubbed))
        z.writestr('bot/.env', env)
        z.writestr('shims/app_build.json', json.dumps({'version': os.environ.get('APP_VERSION_NAME', '').strip() or '0.1.0',
                                                       'version_code': os.environ.get('APP_VERSION_CODE', '').strip() or '1'}))
        for p in sorted((APP / 'pyshims').rglob('*')):
            rel = p.relative_to(APP / 'pyshims')
            if p.is_file() and '__pycache__' not in rel.parts:
                z.write(p, 'shims/' + rel.as_posix())
    data = buf.getvalue()
    (WWW / 'bot.zip').write_bytes(data)
    log(f'bot.zip {len(data) / 1e6:.1f} MB')
    return hashlib.sha1(data).hexdigest()[:10]


ADS_FREQ = (
    ('interstitialMinGapSec', 'ADS_INTERSTITIAL_GAP_SEC', int, 480),
    ('firstInterstitialAfterSec', 'ADS_INTERSTITIAL_FIRST_SEC', int, 300),
    ('maxInterstitialsPerDay', 'ADS_MAX_PER_DAY', int, 10),
    ('appOpenAwaySec', 'ADS_APP_OPEN_AWAY_SEC', int, 600),
    ('appOpenMaxPerDay', 'ADS_APP_OPEN_MAX_PER_DAY', int, 1),
    ('appOpenMinGapSec', 'ADS_APP_OPEN_GAP_SEC', int, 600),
    ('bannerDelaySec', 'ADS_BANNER_DELAY_SEC', int, 20),
)


AD_UNITS = {'banner': 'ADMOB_BANNER_ID', 'interstitial': 'ADMOB_INTERSTITIAL_ID', 'rewarded': 'ADMOB_REWARDED_ID', 'appOpen': 'ADMOB_APP_OPEN_ID', 'native': 'ADMOB_NATIVE_ID'}


def write_ads_config():
    env, internal = os.environ.get, PRODUCT['stage'] == 'internal'
    units = {k: '' if internal else env(name, '').strip() for k, name in AD_UNITS.items()}
    cfg = {'enabled': bool(units['rewarded']), 'testing': internal, 'simulateReward': internal, **units}
    for key, name, cast, default in ADS_FREQ:
        raw = env(name, '').strip()
        try:
            cfg[key] = cast(raw) if raw else default
        except ValueError:
            log(f'CẢNH BÁO: {name}={raw!r} không hợp lệ → dùng {default}')
            cfg[key] = default
    (WWW / 'ads.config.json').write_text(json.dumps(cfg, ensure_ascii=False, indent=1), encoding='utf-8')
    log('quảng cáo:', 'bản nội bộ dùng video giả lập, không gọi AdMob' if internal else 'AdMob' if cfg['enabled'] else 'TẮT')


def write_app_config(build):
    env = lambda k: os.environ.get(k, '').strip()
    cfg = {'reportEmail': env('CONTACT_EMAIL')}
    form_id, entry = env('REPORT_FORM_ID'), env('REPORT_FORM_ENTRY')
    if form_id and entry:
        cfg['reportForm'] = {'id': form_id, 'entry': entry if entry.startswith('entry.') else 'entry.' + entry}
    cfg['pro'] = {'rcKey': env('REVENUECAT_ANDROID_KEY') if FEATURES.get('pro') and PRODUCT['stage'] != 'internal' else '', 'entitlement': env('PRO_ENTITLEMENT') or 'pro'}
    cl_url = env('COMMUNITY_LIBRARY_URL').rstrip('/') if FEATURES.get('community') else ''
    if cl_url and not re.match(r'^https://[^\s/]*vozneli', cl_url, re.I):
        raise SystemExit('COMMUNITY_LIBRARY_URL phải là địa chỉ https của Worker Vozneli (tên miền có chữ "vozneli").')
    cfg['community'] = {'url': cl_url if re.match(r'^https://[^\s/]+', cl_url) else ''}
    (WWW / 'app.config.json').write_text(json.dumps(cfg, ensure_ascii=False), encoding='utf-8')
    (WWW / 'privacy.html').write_text(render_privacy(env('DEVELOPER_NAME'), env('CONTACT_EMAIL'), cfg['pro'], cfg['community'], 'reportForm' in cfg or bool(cfg['reportEmail'])), encoding='utf-8')
    (WWW / 'licenses.html').write_text(render_licenses(), encoding='utf-8')
    (WWW / 'terms.html').write_text(render_terms(env('DEVELOPER_NAME'), env('CONTACT_EMAIL')), encoding='utf-8')
    log('gói PRO:', 'thanh toán Google Play qua RevenueCat' if cfg['pro']['rcKey'] else 'chưa mở bán', '| Free:', ', '.join(f'{k}={v}' for k, v in PRODUCT['free'].items()))
    log('thư viện cộng đồng:', ('Cloudflare Worker ' + cfg['community']['url']) if cfg['community']['url'] else 'TẮT (COMMUNITY_LIBRARY_URL trống hoặc không phải https) – bài học chỉ lưu trên máy')
    log('báo cáo AI:', 'gửi vào Google Form' if 'reportForm' in cfg else ('lưu trên máy + email' if cfg['reportEmail'] else 'CHỈ lưu trên máy (nên đặt REPORT_FORM_ID/REPORT_FORM_ENTRY)'))
    if not env('CONTACT_EMAIL'):
        log('CẢNH BÁO: chưa đặt CONTACT_EMAIL → chính sách quyền riêng tư trong app thiếu email liên hệ (CH Play yêu cầu).')
    return cfg


def csp_allow(html, url):
    m = re.match(r'(https://[^/]+)', url or '')
    if not m or m.group(1) in html:
        return html
    return html.replace('connect-src \'self\'', f"connect-src 'self' {m.group(1)}", 1)


def render_licenses():
    src = APP / 'tools' / 'licenses'
    lock = json.loads((APP / 'package-lock.json').read_text(encoding='utf-8'))['packages']
    wheels = {f.split('-')[0]: f for f in PYODIDE_FILES if f.endswith('.whl')}
    pyodide = json.loads((PYO / 'package.json').read_text(encoding='utf-8'))['version']
    python = json.loads((PYO / 'pyodide-lock.json').read_text(encoding='utf-8'))['info']['python']
    used, listed, body = {}, set(), []
    for block in json.loads((src / 'components.json').read_text(encoding='utf-8')):
        rows = []
        for x in block['items']:
            whl, npm = x.get('whl'), x.get('npm', [])
            listed.update([whl] if whl else npm)
            version = pyodide if x.get('pyodide') else python if x.get('python') else ''
            if npm:
                version = ', '.join(sorted({lock['node_modules/' + n]['version'] for n in npm}))
            elif whl and whl != 'sqlite3':
                version = wheels[whl].split('-')[1]
            if x.get('text'):
                used.setdefault((src / f"{x['text']}.txt").read_text(encoding='utf-8').strip('\n'), []).append(x['name'])
            elif whl and whl != 'sqlite3':
                with zipfile.ZipFile(PYO / wheels[whl]) as z:
                    name = next(n for n in z.namelist() if re.search(r'dist-info/(licenses/)?LICENSE', n))
                    used.setdefault(z.read(name).decode('utf-8').strip('\n'), []).append(x['name'])
            by = ' · ' + escape(x['by']) if x.get('by') else ''
            rows.append(f'<li><b>{escape(x["name"])}</b> {escape(version)}<br>{escape(x["license"])}{by}<br><a href="{escape(x["url"])}">{escape(x["url"])}</a></li>')
        body.append(f'<h2 data-i18n="lic.{block["group"]}"></h2>\n<ul>' + '\n'.join(rows) + '</ul>')
    needed = set(wheels) | set(json.loads((APP / 'package.json').read_text(encoding='utf-8'))['dependencies'])
    if needed != listed:
        raise SystemExit('tools/licenses/components.json chưa khớp thư viện đang đóng gói: ' + ', '.join(sorted(needed ^ listed)))
    texts = [f'<details><summary>{escape(", ".join(names))}</summary><pre>{escape(t)}</pre></details>' for t, names in used.items()]
    page = brand((APP / 'src' / 'licenses.html').read_text(encoding='utf-8'))
    return page.replace('__COMPONENTS__', '\n'.join(body)).replace('__TEXTS__', '\n'.join(texts))


def render_terms(developer='', email=''):
    t = brand((APP / 'src' / 'terms.html').read_text(encoding='utf-8'))
    t = re.sub(r'<!--feature:(\w+)-->(.*?)<!--/feature-->', lambda m: m.group(2) if FEATURES.get(m.group(1)) is True else '', t, flags=re.S)
    return t.replace('__DEVELOPER__', developer or '[DEVELOPER]').replace('__CONTACT_EMAIL__', email or '[CONTACT EMAIL]')


def render_privacy(developer='', email='', pro=None, community=None, reports=False):
    t = brand((APP / 'src' / 'privacy.html').read_text(encoding='utf-8'))
    pro = pro or {}
    community = community or {}
    rows = []
    if FEATURES.get('ads') and PRODUCT['stage'] != 'internal':
        rows.append('<tr><td>Google AdMob<br><a href="https://policies.google.com/technologies/ads" data-i18n="priv.ads_link"></a></td><td data-i18n="priv.ads_data"></td><td data-i18n="priv.ads_use"></td></tr>')
    if community.get('url'):
        rows.append('<tr><td data-i18n="priv.lib_name"></td><td data-i18n="priv.lib_data"></td><td data-i18n="priv.lib_use"></td></tr>')
    if pro.get('rcKey'):
        rows.append('<tr><td><span data-i18n-html="priv.pro_name"></span><br><a href="https://www.revenuecat.com/privacy" data-i18n="priv.rc_link"></a></td>'
                    '<td data-i18n="priv.pro_data"></td><td data-i18n="priv.pro_use"></td></tr>')
    t = re.sub(r'<!--feature:(\w+)-->(.*?)<!--/feature-->', lambda m: m.group(2) if FEATURES.get(m.group(1)) is True else '', t, flags=re.S)
    summary = '<span data-i18n="priv.%s"></span>' % ('server' if community.get('url') else 'noserver')
    if community.get('url'):
        summary += ' <span data-i18n="priv.community_note"></span>'
    report_row = '<tr><td data-i18n="priv.report_name"></td><td data-i18n="priv.report_data"></td><td data-i18n="priv.report_use"></td></tr>' if reports and FEATURES.get('ai_lessons') else ''
    t = t.replace('__PRO_ROWS__', ''.join(rows)).replace('__REPORT_ROW__', report_row).replace('__SUMMARY__', summary)
    return (t.replace('__DEVELOPER__', developer or '[DEVELOPER]').replace('__CONTACT_EMAIL__', email or '[CONTACT EMAIL]')
             .replace('__UPDATED__', time.strftime('%d/%m/%Y')))


SCRIPT_FEATURES = {'ads.js': 'ads', 'community.js': 'community', 'word_audio.js': 'vocab', 'premium.js': 'pro'}


def strip_features(html):
    def tag(m):
        return m.group(0).replace(f' data-feature="{m.group(1)}"', '') if FEATURES.get(m.group(1)) is True else ''
    return re.sub(r'<script [^>]*data-feature="(\w+)"[^>]*></script>\n?', tag, html)


def check_live_gate():
    live = [f for f in ('teacher', 'voice', 'interpreter') if FEATURES.get(f) is True]
    if live and PRODUCT['stage'] != 'internal' and not (FEATURES.get('ads') is True and os.environ.get('ADMOB_REWARDED_ID', '').strip()):
        sys.exit(f'Chưa được bật {live} trong bản công khai khi chưa có đơn vị video thưởng ADMOB_REWARDED_ID.')


def release_config():
    env = lambda k: bool(os.environ.get(k, '').strip())
    on = lambda f: FEATURES.get(f) is True
    return [
        ('DEVELOPER_NAME', True, env('DEVELOPER_NAME')),
        ('CONTACT_EMAIL', True, env('CONTACT_EMAIL')),
        ('REPORT_FORM_ID', on('ai_lessons'), env('REPORT_FORM_ID') and env('REPORT_FORM_ENTRY')),
        ('ADMOB_REWARDED_ID', on('teacher') or on('voice') or on('interpreter'), env('ADMOB_REWARDED_ID')),
        ('REVENUECAT_ANDROID_KEY', on('pro'), env('REVENUECAT_ANDROID_KEY')),
        ('COMMUNITY_LIBRARY_URL', False, env('COMMUNITY_LIBRARY_URL')),
    ]


def check_release_config():
    missing = [name for name, needed, ready in release_config() if needed and not ready]
    if PRODUCT['stage'] != 'internal' and missing:
        sys.exit('Chưa đủ cấu hình cho bản công khai: ' + ', '.join(missing))


def write_product():
    data = {k: PRODUCT[k] for k in ('productId', 'name', 'stage', 'free', 'tts', 'titles', 'features')}
    (WWW / 'product.js').write_text('window.AppProduct=' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')


REMOVED = (
    'bot/commands/vocab6000.py',
    'bot/system/career_catalog.py',
    'bot/system/career_english*.py',
    'bot/system/lesson_engine.py',
    'bot/system/vocab6000*.py',
    'bot/webapp/app-theme-live.css',
    'bot/webapp/career_english*',
    'bot/webapp/hoc_homnay.html',
    'bot/webapp/leo_talk.webp',
    'bot/webapp/lily_talk.webp',
    'bot/webapp/live_translator.js',
    'bot/webapp/taobai.html',
    'bot/webapp/teacher_content.js',
    'bot/webapp/teacher_grammar.js',
    'bot/webapp/teacher_room.css',
    'bot/webapp/teacher_room.js',
    'bot/webapp/teacher_topics.js',
    'bot/webapp/translator.html',
    'bot/webapp/vip.html',
    'bot/webapp/vocab6000',
    'bot/webapp/voice.html',
    'docs/CAREER_ENGLISH.md',
    'tools/pending/browser_test_listening_cloud.js',
    'tools/pending/e2e_ads*.py',
    'tools/pending/e2e_community.py',
    'tools/pending/e2e_contrast.py',
    'tools/pending/e2e_key_video.py',
    'tools/pending/e2e_language.py',
    'tools/pending/e2e_live_pro.py',
    'tools/pending/e2e_offline.py',
    'tools/pending/e2e_page_races.py',
    'tools/pending/e2e_pro_exploits.py',
    'tools/pending/e2e_rewarded_sessions.py',
    'tools/pending/e2e_swipe_nav.py',
    'tools/pending/e2e_v6_list_audio.py',
    'tools/pending/measure*.py',
    'tools/pending/test_career_english.py',
    'tools/pending/test_v6_l10n.py',
    'tools/pending/webcheck.py',
    'tools/pro-quota-worker',
    'tools/test_audio_l10n.mjs',
    'tools/test_career_pro.mjs',
    'tools/test_community_client.mjs',
    'tools/test_free_tier.js',
    'tools/test_lesson_single_audio.py',
    'tools/test_live_webapp_audio.py',
    'tools/test_pro_worker.mjs',
    'tools/test_reminder_defaults.py',
    'tools/test_single_audio.js',
    'tools/test_v6_list_audio.py',
)


def drop_removed():
    if os.environ.get('CI', '').strip().lower() != 'true':
        return
    for name in REMOVED:
        for path in APP.glob(name):
            if path.is_dir():
                shutil.rmtree(path)
            else:
                path.unlink()
            log('bỏ phần cũ còn sót:', path.relative_to(APP).as_posix())


def main():
    drop_removed()
    if not (SRC / 'system' / 'learner.py').exists():
        sys.exit(f'BOT_SRC không đúng: {SRC} (thiếu system/learner.py)')
    check_live_gate()
    check_release_config()
    if WWW.exists():
        shutil.rmtree(WWW)
    WWW.mkdir(parents=True)
    (WWW / 'vendor' / 'pyodide').mkdir(parents=True)
    for f in PYODIDE_FILES:
        shutil.copy2(PYO / f, WWW / 'vendor' / 'pyodide' / f)
    build_webapp()
    build_content()
    h = build_bot_zip()
    build = time.strftime('%Y%m%d.%H%M') + '-' + h
    write_product()
    write_ads_config()
    app_cfg = write_app_config(build)
    for f in ('index.html', 'tokens.css', 'app.css', 'app.js', 'pretty.js', 'guide.js', 'ads.js', 'worker.js', 'inpage.js', 'backup_pack.js', 'persist.js', 'premium.js', 'community.js', 'wav.js', 'tts_queue.js', 'word_audio.js', 'theme.js', 'i18n.js'):
        if f in SCRIPT_FEATURES and FEATURES.get(SCRIPT_FEATURES[f]) is not True:
            continue
        t = (APP / 'src' / f).read_text(encoding='utf-8').replace('__BUILD__', build)
        t = brand(t)
        if f == 'index.html':
            t = strip_features(t)
            t = csp_allow(t, (app_cfg.get('community') or {}).get('url', ''))
        (WWW / f).write_text(t, encoding='utf-8')
    build_i18n()
    if (SRC / 'models.json').exists():
        shutil.copy2(SRC / 'models.json', WWW / 'models.json')
    for extra in (APP / 'src' / 'assets').glob('*') if (APP / 'src' / 'assets').exists() else []:
        shutil.copy2(extra, WWW / extra.name)
    size = sum(p.stat().st_size for p in WWW.rglob('*') if p.is_file())
    log('tính năng tắt:', ', '.join(k for k, v in FEATURES.items() if v is not True))
    log(f'www ready: build {build}, {size / 1e6:.1f} MB')


if __name__ == '__main__':
    try:
        main()
    except PatchError as e:
        sys.exit('[build] LỖI: ' + str(e))
