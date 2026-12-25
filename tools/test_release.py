#!/usr/bin/env python3
import json
import os
import re
import sys
from pathlib import Path

import build
import release_check

APP = Path(__file__).resolve().parent.parent
RELEASED = json.loads((APP / 'bot/i18n/registry.json').read_text(encoding='utf-8'))['uiReleased']
passed = failed = 0


def check(ok, msg, extra=''):
    global passed, failed
    passed += bool(ok)
    failed += not ok
    print(('  ✓ ' if ok else '  ✗ ') + msg + (f'  → {extra}' if not ok and extra != '' else ''))


def cat(lang):
    return json.loads((APP / 'bot/i18n' / lang / 'app.json').read_text(encoding='utf-8'))


print('Trang cửa hàng')
texts = release_check.listing()
check(set(texts) == {'en', 'vi'} and not release_check.problems(texts), 'tiêu đề 30, mô tả ngắn 80, mô tả dài 4.000 ký tự, không có lời hứa quá mức', release_check.problems(texts))
known = release_check.facts()
check(all(re.search(rf'\b{known["words"]}\b', t['full']) and '{' not in t['full'] for t in texts.values()), 'số lượng lấy từ dữ liệu thật', known)
check(all(str(known['minutes']) in t['full'] and 'API key' in t['full'] and ('18' in t['full']) for t in texts.values()), 'nói rõ 4 phút mỗi cuộc gọi, cần API key, tuổi 18')
check(not any(re.search(r'A1.{0,6}C2|C1|C2', t['full']) for t in texts.values()), 'không quảng cáo lộ trình A1–C2 khi chưa được duyệt')
check(bool(release_check.problems({'en': {'title': 'V' * 31, 'short': 'The best app', 'full': 'x'}})) and len(release_check.problems({'en': {'title': 'V' * 31, 'short': 'The best app', 'full': 'x'}})) == 2, 'kiểm tra bắt được tiêu đề dài và lời hứa quá mức')
claim = {'en': {'title': 'V', 'short': 's', 'full': '6,000 words'}}
check(not release_check.problems(claim, 6000) and len(release_check.problems(claim, 5800)) == 1, 'chỉ được ghi 6.000 từ khi kho có đúng 6.000 mục')

print('Chính sách quyền riêng tư khớp với app')
kinds = {'form': build.render_privacy('A', 'a@b.c', reports=True), 'none': build.render_privacy('A', 'a@b.c')}
check('priv.report_name' in kinds['form'] and 'priv.report_name' not in kinds['none'] and '__' not in kinds['form'] + kinds['none'], 'mục báo cáo AI chỉ có khi app gửi báo cáo đi')
check('youtube' not in kinds['form'].lower() and not any(k.startswith(('kv.', 'priv.yt', 'priv.fb')) for lang in RELEASED for k in cat(lang)), 'không còn video lấy key và dịch vụ không dùng')
for lang in RELEASED:
    c = cat(lang)
    google = c['priv.d_backup'] + c['priv.keep']
    check('Google' in c['priv.d_backup'] and 'API' in c['priv.d_backup'] and 'Block Store' in google and c['priv.keep'].count('<li>') == 4 and 'API' in c['priv.keep'], f'{lang}: nói rõ API key nằm trong bản sao lưu Google và cách xóa')
    check('Google' in c['vz.ip.history_sub'] and 'Google' in c['priv.keep'].split('</li>')[1], f'{lang}: lịch sử phiên dịch có trong bản sao lưu Google')
    check(re.search(r'(?<!\d)20(?!\d)', c['priv.gemini_data']) and 'vz.report_local' in c, f'{lang}: có audio từ vựng, lời giải thích kế hoạch; báo cáo chưa gửi được thì nói thật')
used = '\n'.join(p.read_text(encoding='utf-8') for p in [*(APP / 'src').glob('*.js'), *(APP / 'bot/webapp').glob('*.js')])
hosts = {h for h in re.findall(r'(?:https|wss)://([a-z0-9.-]+\.[a-z]{2,})', used)} - {'aistudio.google.com', 'play.google.com', 'www.revenuecat.com'}
check(hosts <= {'generativelanguage.googleapis.com', 'docs.google.com', 'api.cloudflare.com', 'ai.google.dev', 'policies.google.com'}, 'mọi máy chủ app gọi tới đều có trong chính sách', sorted(hosts))

print('Trang giấy phép')
page = build.render_licenses()
check('__' not in re.sub(r'<pre>.*?</pre>', '', page, flags=re.S) and page.count('<details>') >= 15 and all(k in page for k in ('Mozilla Public License Version 2.0', 'Apache License', 'PYTHON SOFTWARE FOUNDATION LICENSE', 'https://github.com/pyodide/pyodide')), 'nêu đủ thư viện, toàn văn giấy phép và nơi lấy mã nguồn')
kept = list(build.PYODIDE_FILES)
build.PYODIDE_FILES.append('thuvien_moi-1.0-py3-none-any.whl')
try:
    build.render_licenses()
    stopped = ''
except SystemExit as e:
    stopped = str(e)
build.PYODIDE_FILES[:] = kept
check('thuvien_moi' in stopped, 'thêm thư viện mà chưa ghi giấy phép thì build dừng', stopped)

print('Cổng phát hành')
saved, stage = dict(os.environ), build.PRODUCT['stage']
names = [n for n, needed, _ in build.release_config() if needed]
check(names == ['DEVELOPER_NAME', 'CONTACT_EMAIL', 'REPORT_FORM_ID', 'ADMOB_REWARDED_ID', 'REVENUECAT_ANDROID_KEY'], 'danh sách cấu hình bắt buộc', names)


def blocked(env, stage):
    os.environ.clear()
    os.environ.update({k: v for k, v in saved.items() if k not in (*names, 'REPORT_FORM_ENTRY')} | env)
    build.PRODUCT['stage'] = stage
    try:
        build.check_release_config()
        return ''
    except SystemExit as e:
        return str(e)


full = {n: 'x' for n in names} | {'REPORT_FORM_ENTRY': '1'}
check(blocked({}, 'internal') == '', 'bản nội bộ dựng được khi chưa có cấu hình')
check(all(n in blocked({}, 'public') for n in names), 'bản công khai dừng và nêu tên cấu hình còn thiếu')
check('REPORT_FORM_ID' in blocked({k: v for k, v in full.items() if k != 'REPORT_FORM_ENTRY'}, 'public') and blocked(full, 'public') == '', 'đủ cấu hình thì qua cổng')
build.PRODUCT['stage'] = stage
os.environ.clear()
os.environ.update(saved)
print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
