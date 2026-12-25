#!/usr/bin/env python3
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
passed = failed = 0


def check(ok, msg, extra=''):
    global passed, failed
    passed += bool(ok)
    failed += not ok
    print(('  ✓ ' if ok else '  ✗ ') + msg + (f'  → {extra}' if not ok and extra != '' else ''))


def read(rel):
    return (APP / rel).read_text(encoding='utf-8')


P = json.loads(read('bot/product.json'))
print('Danh tính')
check((P['productId'], P['name'], P['applicationId'], P['debugSuffix']) == ('vozneli', 'Vozneli', 'vn.vozneli.spanish', '.dev'), 'cấu hình thương hiệu chung', P)
gradle = read('android/app/build.gradle')
check('product.json' in gradle and "namespace = 'vn.vozneli.spanish'" in gradle.replace('"', "'"), 'Gradle đọc cấu hình chung, namespace mới')
check('applicationIdSuffix' in gradle, 'bản debug có đuôi riêng, cài song song được')
java = list((APP / 'android/app/src').rglob('*.java'))
check(java and all('package vn.vozneli.spanish' in p.read_text(encoding='utf-8') for p in java if 'androidTest' not in p.parts and '/test/' not in p.as_posix()), 'mọi lớp Java thuộc gói mới')
cap = json.loads(read('capacitor.config.json'))
check(cap['appId'] == P['applicationId'] and cap['appName'] == P['name'], 'Capacitor cùng mã ứng dụng', cap)
strings = {e.get('name'): e.text for e in ET.parse(APP / 'android/app/src/main/res/values/strings.xml').getroot()}
check(strings.get('app_name') in (P['name'], None) and strings.get('package_name', P['applicationId']) == P['applicationId'], 'strings.xml cùng tên', strings)
pkg = json.loads(read('package.json'))
check(pkg['name'] == 'vozneli' and not re.search('admob|revenuecat', json.dumps(pkg) + read('package-lock.json')), 'npm mang tên mới, không còn gói quảng cáo và thanh toán')
for f in ('android/app/capacitor.build.gradle', 'android/capacitor.settings.gradle', 'android/app/src/main/assets/capacitor.plugins.json'):
    if (APP / f).exists():
        check(not re.search('admob|revenuecat', read(f), re.I), f'{f}: không nối thư viện quảng cáo, thanh toán')

print('CI')
flows = sorted(p.relative_to(APP).as_posix() for p in (APP / '.github').rglob('*.yml'))
check(flows == ['.github/workflows/android.yml'], 'chỉ còn một workflow', flows)
wf = read('.github/workflows/android.yml')
on = re.search(r'^on:\n((?:  .*\n|\n)+)', wf, re.M).group(1)
check('workflow_dispatch' in on and not re.search(r'\b(push|schedule|pull_request|release|workflow_run)\b', on), 'chỉ chạy khi bấm tay', on)
check(not re.search(r'secrets\.|softprops|wrangler|assembleRelease|bundleRelease', wf), 'không triển khai máy chủ, không dùng secrets hay ký bản phát hành')
check('gh release create' in wf and '--prerelease' in wf and 'upload-artifact' not in wf and re.findall(r'^\s+(\w[\w-]*): write$', wf, re.M) == ['contents'], 'APK debug lên Releases dạng pre-release, chỉ có quyền ghi contents')
check('assembleDebug' in wf, 'chỉ dựng APK debug')

print('Tài nguyên cũ')
SKIP = {'.git', 'node_modules', 'www', 'vendor', '__pycache__', 'test-shots', 'build', '.gradle', 'vozneli_data', 'public'}
OLD = re.compile(r'vn\.englishcoach|englishcoach|ca-app-pub-3204590644163533|LeoLily|\bengmio\b', re.I)
hits = []
for p in APP.rglob('*'):
    rel = p.relative_to(APP)
    if p.is_dir() or SKIP & set(rel.parts) or p.suffix not in ('.js', '.mjs', '.json', '.py', '.html', '.css', '.xml', '.gradle', '.java', '.yml', '.toml', '.sh', '.sql', '.example'):
        continue
    if rel.parts[:2] == ('tools', 'pending') or p.name == 'test_identity.py' or p.name in ('test_packaging.py', 'test_i18n.py', 'test_es_content.py'):
        continue
    if OLD.search(p.read_text(encoding='utf-8', errors='replace')):
        hits.append(rel.as_posix())
check(not hits, 'mã nguồn không còn mã ứng dụng, mã quảng cáo hay tên app cũ', hits[:10])
for w in ('community-library-worker',):
    toml = read(f'tools/{w}/wrangler.toml')
    check('vozneli' in toml and set(re.findall(r'database_id\s*=\s*"([0-9a-f]{8}-[^"]*)"', toml)) <= {'15c160bb-5d26-4a3c-b84b-b1167c50f645'}, f'{w}: không trỏ tới máy chủ của app cũ')
secret = re.compile(r'AIza[0-9A-Za-z_\-]{35}|-----BEGIN [A-Z ]*PRIVATE KEY|gsk_[A-Za-z0-9]{20}|goog_[A-Za-z0-9]{20}')
leaks = [p.relative_to(APP).as_posix() for p in APP.rglob('*') if p.is_file() and not SKIP & set(p.relative_to(APP).parts) and p.stat().st_size < 3_000_000 and 'test' not in p.name and secret.search(p.read_text(encoding='utf-8', errors='replace'))]
check(not leaks, 'không có khóa bí mật trong mã nguồn', leaks)
binary = [p.relative_to(APP).as_posix() for p in APP.rglob('*') if p.suffix in ('.keystore', '.jks', '.p12', '.pem', '.db') and not SKIP & set(p.relative_to(APP).parts)]
check(not binary, 'không có keystore hay cơ sở dữ liệu cá nhân', binary)

print('Dữ liệu tách riêng')
src = read('src/app.js') + read('src/persist.js') + read('src/backup_pack.js') + read('src/worker.js') + read('pyshims/app_runtime.py')
check('/app/bot/vozneli_data' in src and 'vozneli.db' in src and 'vozbackup' in src and 'vozneli_persist' in read('android/app/src/main/res/xml/backup_rules.xml') + src, 'thư mục dữ liệu, tệp CSDL và định dạng sao lưu mang tên riêng')
keys = set()
for f in [*(APP / 'src').glob('*.js'), *(APP / 'bot/webapp').rglob('*.js'), *(APP / 'bot/webapp').rglob('*.html')]:
    t = f.read_text(encoding='utf-8')
    keys |= set(re.findall(r"(?:localStorage\.(?:get|set|remove)Item|\bLS\.(?:get|set|del)|store\.(?:get|set))\('([^']+)'", t))
bad = sorted(k for k in keys if not k.startswith('vz_'))
check(keys and not bad, f'{len(keys)} khóa localStorage đều có tiền tố vz_', bad)

print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
