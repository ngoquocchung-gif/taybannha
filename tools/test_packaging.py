#!/usr/bin/env python3
import ast
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

from PIL import Image

APP = Path(__file__).resolve().parent.parent
RES = APP / 'android' / 'app' / 'src' / 'main' / 'res'
MANIFEST = APP / 'android' / 'app' / 'src' / 'main' / 'AndroidManifest.xml'
CAP_RES = APP / 'node_modules' / '@capacitor' / 'android' / 'capacitor' / 'src' / 'main' / 'res'
passed = failed = 0


def check(ok, msg, extra=''):
    global passed, failed
    if ok:
        passed += 1
    else:
        failed += 1
    print(('  ✓ ' if ok else '  ✗ ') + msg + (f'  → {extra}' if (extra and not ok) else ''))


print('Gói Pyodide')
tree = ast.parse((APP / 'tools' / 'build.py').read_text(encoding='utf-8'))
files = next(ast.literal_eval(n.value) for n in tree.body if isinstance(n, ast.Assign) and any(getattr(t, 'id', '') == 'PYODIDE_FILES' for t in n.targets))
lock = json.loads((APP / 'vendor' / 'pyodide' / 'pyodide-lock.json').read_text(encoding='utf-8'))['packages']
worker = (APP / 'src' / 'worker.js').read_text(encoding='utf-8')
runtime = (APP / 'pyshims' / 'app_runtime.py').read_text(encoding='utf-8')
pkgs = set()
for m in re.finditer(r"loadPackage\(\[([^\]]*)\]", worker):
    pkgs |= set(re.findall(r"'([\w-]+)'", m.group(1)))
pkgs |= set(re.findall(r"loadPackage\('([\w-]+)'\)", runtime))
need, todo = set(), list(pkgs)
while todo:
    p = todo.pop()
    if p in need:
        continue
    need.add(p)
    todo += lock[p].get('depends', [])
missing = sorted(lock[p]['file_name'] for p in need if lock[p]['file_name'] not in files)
check(not missing, f'mọi gói được nạp ({", ".join(sorted(need))}) có file trong PYODIDE_FILES', str(missing))
check(all((APP / 'vendor' / 'pyodide' / f).exists() for f in files), 'mọi file trong PYODIDE_FILES có trong vendor/pyodide')
check('ssl' not in need and 'libopenssl' not in need, "không nạp 'ssl'/'libopenssl' (GĐ10)")
check(not any('ssl' in f for f in files), 'build không chép ssl/libopenssl vào www (giảm ~1,5 MB)')
bad = []
for f in list((APP / 'bot').rglob('*.py')) + list((APP / 'pyshims').rglob('*.py')):
    if '__pycache__' in f.parts or 'tests' in f.parts:
        continue
    t = f.read_text(encoding='utf-8', errors='replace')
    if re.search(r'^\s*(import ssl\b|from ssl import|import _ssl|import _hashlib)', t, re.M):
        bad.append(str(f.relative_to(APP)))
check(not bad, 'mã Python (bot/, pyshims/) không import ssl/_hashlib', ', '.join(bad))
harness = (APP / 'tools' / 'node_harness.mjs').read_text(encoding='utf-8')
check("['sqlite3', 'requests']" in harness, 'node_harness nạp cùng bộ gói với worker.js (test Pyodide chạy đúng điều kiện app)')
www = APP / 'www' / 'vendor' / 'pyodide'
if www.exists():
    check(not list(www.glob('*ssl*')), 'bản build www/ hiện tại không chứa ssl/libopenssl', str(list(www.glob('*ssl*'))))

print('Tài nguyên Android')
xmls = sorted(RES.rglob('*.xml')) + [MANIFEST]
broken = []
for f in xmls:
    try:
        ET.parse(f)
    except ET.ParseError as e:
        broken.append(f'{f.relative_to(APP)}: {e}')
check(not broken, f'{len(xmls)} file XML (res + manifest) đúng cú pháp', '; '.join(broken))

have = {}
dups = []
for d in sorted(p for p in RES.iterdir() if p.is_dir()):
    rtype = d.name.split('-')[0]
    if rtype == 'values':
        for f in d.glob('*.xml'):
            for el in ET.parse(f).getroot():
                n = el.get('name')
                if n:
                    have.setdefault((el.tag if el.tag != 'item' else el.get('type'), n), []).append(str(f.relative_to(RES)))
        continue
    seen = {}
    for f in d.iterdir():
        name = f.name.split('.')[0]
        if name in seen:
            dups.append(f'{d.name}/{seen[name]} + {f.name}')
        seen[name] = f.name
        have.setdefault((rtype, name), []).append(str(f.relative_to(RES)))
check(not dups, 'không có resource trùng tên trong cùng thư mục (vd. .png + .webp)', '; '.join(dups))

lib_colors = set()
lib_styles = set()
if CAP_RES.exists():
    for f in (CAP_RES / 'values').glob('*.xml'):
        for el in ET.parse(f).getroot():
            (lib_colors if el.tag == 'color' else lib_styles if el.tag == 'style' else set()).add(el.get('name'))
else:
    lib_colors = {'colorPrimary', 'colorPrimaryDark', 'colorAccent'}
    lib_styles = {'AppTheme.NoActionBar'}
refs = []
for f in xmls:
    for t, n in re.findall(r'@(drawable|mipmap|color|style)/([\w.]+)', f.read_text(encoding='utf-8')):
        refs.append((t, n, f.relative_to(APP)))
cap = json.loads((APP / 'capacitor.config.json').read_text(encoding='utf-8'))
small = (((cap.get('plugins') or {}).get('LocalNotifications') or {}).get('smallIcon'))
if small:
    refs.append(('drawable', small, 'capacitor.config.json'))
unres = []
for t, n, src in refs:
    ok = (t, n) in have or (t == 'color' and n in lib_colors) or (t == 'style' and (n in lib_styles or ('style', n) in have))
    if t == 'drawable' and not ok:
        ok = ('mipmap', n) in have
    if not ok:
        unres.append(f'@{t}/{n} ({src})')
check(not unres, f'{len(refs)} tham chiếu @drawable/@mipmap/@color/@style đều có resource', '; '.join(unres))

styles = ET.parse(RES / 'values' / 'styles.xml').getroot()
launch = next((s for s in styles if s.get('name') == 'AppTheme.NoActionBarLaunch'), None)
items = {i.get('name'): (i.text or '').strip() for i in (launch if launch is not None else [])}
check(launch is not None and launch.get('parent') == 'Theme.SplashScreen', 'theme khởi động kế thừa Theme.SplashScreen (androidx.core:core-splashscreen)')
check(items.get('windowSplashScreenBackground', '').startswith('@color/') and items.get('windowSplashScreenAnimatedIcon', '').startswith(('@mipmap/', '@drawable/'))
      and items.get('postSplashScreenTheme') == '@style/AppTheme.NoActionBar', 'splash: nền màu + biểu tượng + postSplashScreenTheme', json.dumps(items))
check('android:background' not in items and not list(RES.glob('drawable*/splash.*')), 'không còn ảnh splash toàn màn hình (drawable*/splash.png)')
gradle = (APP / 'android' / 'app' / 'build.gradle').read_text(encoding='utf-8')
check('androidx.core:core-splashscreen' in gradle, 'build.gradle có dependency core-splashscreen')
mins = re.search(r'minSdkVersion\s*=\s*(\d+)', (APP / 'android' / 'variables.gradle').read_text(encoding='utf-8'))
check(mins and int(mins.group(1)) >= 18, f'minSdk {mins and mins.group(1)} ≥ 18 → hỗ trợ WebP lossless + trong suốt')
webps = sorted(RES.glob('mipmap-*/*.webp'))
okw = []
for f in webps:
    b = f.read_bytes()
    try:
        im = Image.open(f)
        im.load()
        okw.append(b[:4] == b'RIFF' and b[8:12] == b'WEBP' and b[12:16] == b'VP8L' and im.size[0] == im.size[1])
    except Exception:
        okw.append(False)
check(len(webps) == 15 and all(okw), f'{len(webps)} icon mipmap là WebP lossless (VP8L) đọc được, vuông')
check(not list(RES.glob('mipmap-*/*.png')), 'không còn icon PNG trùng tên')
sizes = {d: Image.open(RES / f'mipmap-{d}' / 'ic_launcher.webp').size[0] for d in ('mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi')}
check(sizes == {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}, f'kích thước icon theo mật độ đúng {sizes}')

JAVA = APP / 'android' / 'app' / 'src' / 'main' / 'java'
plugins = [f.stem for f in JAVA.rglob('*.java') if '@CapacitorPlugin' in f.read_text(encoding='utf-8')]
activity = next(JAVA.rglob('MainActivity.java')).read_text(encoding='utf-8')
registered = re.findall(r'registerPlugin\((\w+)\.class\)', activity)
check(plugins and sorted(plugins) == sorted(registered), 'MainActivity đăng ký đủ plugin Capacitor tự viết', f'{plugins} / {registered}')
check('PersistStorePlugin' not in plugins or 'play-services-auth-blockstore' in gradle, 'build.gradle có thư viện Block Store cho PersistStorePlugin')

variables = (APP / 'android' / 'variables.gradle').read_text(encoding='utf-8')
root_gradle = (APP / 'android' / 'build.gradle').read_text(encoding='utf-8')
blob = gradle + root_gradle + variables + MANIFEST.read_text(encoding='utf-8') + (APP / 'package.json').read_text(encoding='utf-8') + (APP / 'capacitor.config.json').read_text(encoding='utf-8')
check(not re.search(r'firebase|google-services|admob|play-services-ads|revenuecat|ca-app-pub', blob, re.I), 'Gradle, manifest và npm không còn Firebase, AdMob, RevenueCat')
check(not (RES / 'xml' / 'remote_config_defaults.xml').exists() and not list(APP.rglob('google-services.json')), 'không có tệp cấu hình Firebase')

if (APP / 'www').exists():
    import io
    import zipfile
    print('Bản build')
    W = APP / 'www'
    product = json.loads((APP / 'bot' / 'product.json').read_text(encoding='utf-8'))
    names = [p.relative_to(W).as_posix() for p in W.rglob('*') if p.is_file()]
    need = ['webapp/leccion.html', 'webapp/crear.html', 'webapp/lesson_files.js', 'webapp/vip_lesson_core.js', 'webapp/practica.html', 'webapp/grammar.html', 'webapp/es_content.js', 'webapp/es_grader.js', 'webapp/es_ui.js', 'product.js']
    check(all(n in names for n in need), 'www/ có trang bài học, luyện tập, ngữ pháp và nội dung', [n for n in need if n not in names])
    features = json.loads((APP / 'bot' / 'product.json').read_text(encoding='utf-8'))['features']
    pages = {'vocab': r'palabras|word_audio', 'teacher': r'profesor|live_teacher', 'career': 'career', 'interpreter': r'interprete\.|live_interpreter|interpreter_facts', 'speaking': 'speaking', 'listening': 'listening',
             'writing': 'writing', 'quiz': 'quiz', 'ads': r'ads\.js', 'pro': 'premium', 'community': 'community'}
    off = '|'.join(['hoc_homnay', 'taobai'] + [rx for f, rx in pages.items() if features[f] is not True])
    hidden = [n for n in names if re.search(off, n)]
    check(not hidden, 'www/ không chứa trang và kho của phần đang ẩn', hidden[:5])
    z = zipfile.ZipFile(W / 'bot.zip')
    inside = z.namelist()
    check({'bot/content/es/bank.json', 'bot/content/es/grammar.json', 'bot/content/es/ideas.json', 'bot/content/es/lessons/es-a1-cafe-001.json', 'bot/product.json'} <= set(inside), 'bot.zip có nội dung tiếng Tây Ban Nha')
    data = [n for n in inside if re.search(r'6000.*\.(json|db|csv)|words.*\.json|\.db$|\.wav$|\.mp3$', n)]
    check(not data, 'bot.zip không chứa kho từ tiếng Anh', data[:5])
    old = []
    for n in names:
        if n.endswith(('.js', '.html', '.json', '.css')) and not n.startswith('vendor/'):
            if re.search(r'engmio|leolily|englishcoach|english ai tutor|ca-app-pub-(?!3940256099942544)|appl_|goog_[A-Za-z]{8}|AIza[0-9A-Za-z_-]{30}', (W / n).read_text(encoding='utf-8', errors='replace'), re.I):
                old.append(n)
    check(not old, 'www/ không còn tên, mã ứng dụng cũ hay khóa', old)
    check(product['stage'] == 'internal' and '"stage":"internal"' in (W / 'product.js').read_text(encoding='utf-8') and 'vz.internal' in (W / 'app.js').read_text(encoding='utf-8'), 'bản dựng mang nhãn thử nội bộ')

print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
