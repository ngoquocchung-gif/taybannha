#!/usr/bin/env python3
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
WWW = APP / 'www'
PRODUCT = json.loads((APP / 'bot' / 'product.json').read_text(encoding='utf-8'))
ASSETS = 'assets/public/'
FORBIDDEN = ('com.google.android.gms.permission.AD_ID', 'com.android.vending.BILLING', 'android.permission.SCHEDULE_EXACT_ALARM', 'android.permission.READ_CONTACTS', 'android.permission.ACCESS_FINE_LOCATION')
NEEDED = ('android.permission.INTERNET', 'android.permission.RECORD_AUDIO', 'android.permission.POST_NOTIFICATIONS')
SECRET = re.compile(rb'AIza[0-9A-Za-z_-]{35}|-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[0-9A-Za-z]{36}')
KEY_FILE = re.compile(r'\.(jks|keystore|p12|pem)$|(^|/)(google-services\.json|\.env)$')


def aapt():
    home = os.environ.get('ANDROID_HOME') or os.environ.get('ANDROID_SDK_ROOT') or ''
    found = sorted(Path(home, 'build-tools').glob('*/aapt2'), key=lambda p: [int(x) if x.isdigit() else 0 for x in re.split(r'[.-]', p.parent.name)]) if home else []
    return str(found[-1]) if found else shutil.which('aapt2')


def badging(text):
    pick = lambda rx: (re.search(rx, text) or [None, ''])[1]
    return {'package': pick(r"^package: name='([^']+)'"), 'versionCode': pick(r"versionCode='([^']*)'"), 'versionName': pick(r"versionName='([^']*)'"),
            'label': pick(r"(?m)^application-label:'([^']*)'"), 'minSdk': pick(r"(?m)^(?:minSdkVersion|sdkVersion):'(\d+)'"), 'targetSdk': pick(r"(?m)^targetSdkVersion:'(\d+)'"),
            'debuggable': 'application-debuggable' in text, 'permissions': sorted(set(re.findall(r"(?m)^uses-permission(?:-sdk-\d+)?: name='([^']+)'", text)))}


def contents(apk, www=WWW):
    bad = []
    with zipfile.ZipFile(apk) as z:
        if z.testzip():
            bad.append('APK hỏng')
        names = set(z.namelist())
        packed = {n[len(ASSETS):] for n in names if n.startswith(ASSETS) and not n.endswith('/')}
        ours = {p.relative_to(www).as_posix(): p for p in www.rglob('*') if p.is_file()}
        bad += [f'thiếu {n}' for n in sorted(set(ours) - packed)][:10]
        bad += [f'khác bản dựng {n}' for n, p in sorted(ours.items()) if n in packed and hashlib.sha256(z.read(ASSETS + n)).digest() != hashlib.sha256(p.read_bytes()).digest()][:10]
        bad += [f'thừa {n}' for n in sorted(packed - set(ours)) if not n.startswith('cordova')][:10]
        bad += [f'tệp khóa {n}' for n in sorted(names) if KEY_FILE.search(n)]
        for n in sorted(packed):
            if n.endswith(('.js', '.html', '.json', '.zip')) and 'vendor/' not in n and SECRET.search(z.read(ASSETS + n)):
                bad.append(f'có khóa bí mật trong {n}')
    return bad


def identity(info):
    bad = []
    want = PRODUCT['applicationId'] + PRODUCT['debugSuffix']
    if info['package'] != want:
        bad.append(f"tên gói {info['package']!r}, cần {want!r}")
    if info['label'] != PRODUCT['name']:
        bad.append(f"tên hiển thị {info['label']!r}, cần {PRODUCT['name']!r}")
    if not info['debuggable']:
        bad.append('không phải bản debug')
    bad += [f'thiếu quyền {p}' for p in NEEDED if p not in info['permissions']]
    bad += [f'quyền không được có {p}' for p in FORBIDDEN if p in info['permissions']]
    return bad


def main():
    if len(sys.argv) != 2:
        sys.exit('Dùng: python3 tools/check_apk.py <tệp.apk>')
    apk, tool = Path(sys.argv[1]), aapt()
    bad = contents(apk)
    print(f'{apk.name}: {apk.stat().st_size / 1e6:.1f} MB, sha256 {hashlib.sha256(apk.read_bytes()).hexdigest()}')
    if tool:
        info = badging(subprocess.run([tool, 'dump', 'badging', str(apk)], capture_output=True, text=True, check=True).stdout)
        print(f"gói {info['package']} · {info['label']} · phiên bản {info['versionName']} ({info['versionCode']}) · Android SDK {info['minSdk']} đến {info['targetSdk']}")
        print('quyền: ' + ', '.join(p.rsplit('.', 1)[-1] for p in info['permissions']))
        bad += identity(info)
    else:
        print('Không có aapt2 (ANDROID_HOME): bỏ qua kiểm tra tên gói và quyền.')
    for x in bad:
        print('✗ ' + x)
    print('APK đạt' if not bad else f'APK có {len(bad)} lỗi')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
