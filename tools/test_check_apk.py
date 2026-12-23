#!/usr/bin/env python3
import sys
import tempfile
import zipfile
from pathlib import Path

import check_apk

passed = failed = 0


def check(ok, msg, extra=''):
    global passed, failed
    passed += bool(ok)
    failed += not ok
    print(('  ✓ ' if ok else '  ✗ ') + msg + (f'  → {extra}' if not ok and extra != '' else ''))


GOOD = """package: name='vn.vozneli.spanish.dev' versionCode='7' versionName='0.1.7' platformBuildVersionName='16' platformBuildVersionCode='36' compileSdkVersion='36' compileSdkVersionCodename='16'
minSdkVersion:'24'
targetSdkVersion:'36'
uses-permission: name='android.permission.INTERNET'
uses-permission: name='android.permission.RECORD_AUDIO'
uses-permission: name='android.permission.POST_NOTIFICATIONS'
application-label:'Vozneli'
application-label-vi:'Vozneli'
application: label='Vozneli' icon='res/a.xml'
application-debuggable
"""


def build(tmp, change=None):
    www = Path(tmp) / 'www'
    files = {'index.html': b'<html>', 'app.js': b'let a', 'bot.zip': b'PK', 'vendor/pyodide/x.wasm': b'\0asm'}
    for name, data in files.items():
        (www / name).parent.mkdir(parents=True, exist_ok=True)
        (www / name).write_bytes(data)
    files['cordova.js'] = b''
    apk = Path(tmp) / 'a.apk'
    with zipfile.ZipFile(apk, 'w') as z:
        packed = {check_apk.ASSETS + k: v for k, v in files.items()} | {'classes.dex': b'dex'}
        for name, data in (change(packed) if change else packed).items():
            z.writestr(name, data)
    return check_apk.contents(apk, www)


def without(d, name):
    return {k: v for k, v in d.items() if not k.endswith(name)}


print('Kiểm tra APK')
info = check_apk.badging(GOOD)
check(info['package'] == 'vn.vozneli.spanish.dev' and info['versionName'] == '0.1.7' and info['minSdk'] == '24' and len(info['permissions']) == 3, 'đọc tên gói, phiên bản, quyền', info)
check(check_apk.identity(info) == [], 'bản đúng thì không báo lỗi', check_apk.identity(info))
wrong = check_apk.identity(check_apk.badging(GOOD.replace('vn.vozneli.spanish.dev', 'vn.example.other').replace("android.permission.INTERNET'", "com.google.android.gms.permission.AD_ID'").replace('application-debuggable', '')))
check(len(wrong) == 4, 'sai gói, thiếu quyền, có quyền quảng cáo, không phải debug đều bị chỉ ra', wrong)
key = b'AIza' + b'B' * 35
for name, change, want in [
    ('gói đủ tệp', None, 0),
    ('thiếu bot.zip', lambda d: without(d, 'bot.zip'), 1),
    ('tệp cũ hơn bản dựng', lambda d: {**d, check_apk.ASSETS + 'app.js': b'cu'}, 1),
    ('trang thừa', lambda d: {**d, check_apk.ASSETS + 'webapp/vip.html': b'x'}, 1),
    ('có khóa ký', lambda d: {**d, 'assets/release.jks': b'x'}, 1),
    ('lộ API key', lambda d: {**d, check_apk.ASSETS + 'app.js': b'k=' + key}, 2),
]:
    with tempfile.TemporaryDirectory() as tmp:
        got = build(tmp, change)
        check(len(got) == want, name, got)
print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
