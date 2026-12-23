#!/usr/bin/env python3
import glob
import json
import os
import re
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
BANNED = re.compile(r'HTTP\s*\d|\b[45]\d\d\b|\bTTS\b|\bJSON\b|\bWebView\b|\bCORS\b|Files API|FLUX|SQLite|\bgemini-\d|\{(e|msg|err|error|last_error|split|status|model)\}|%s', re.I)
APP_PREFIXES = ('vc.', 'wp.', 'app.friendly_gemini_error.', 'lc.q_', 'lc.f_', 'tl.e_', 'ak.busy_http', 'ak.invalid_http', 'hh.unexpected', 'app.learn_hub.loi', 'inpage.common.loi_ai_http', 'app.usage_label.')
APP_ALLOW = {'vc.seconds'}
BOT_PREFIXES = ('bot.lesson_web.', 'bot.live_web.', 'bot.audio.', 'bot.live.', 'bot.listening.tts_reason.', 'bot.listening.generate.', 'bot.listening.start.', 'bot.app_runtime.import_db.', 'bot.app_runtime.check_import_file.', 'bot.app_runtime.generate', 'bot.app_runtime.models_refresh.', 'bot.learning_hub.clean_metadata.', 'bot.learning_hub.normalize_activity.', 'bot.learning_hub.update_task_status.')
BOT_ALLOW = {'bot.app_runtime.import_db.nhap_du_lieu_loi_va_khoi'}

passed = failed = 0


def check(ok, name, detail=''):
    global passed, failed
    if ok:
        passed += 1
        print('  ✓ ' + name)
    else:
        failed += 1
        print('  ✗ ' + name + ('  → ' + detail if detail else ''))


def scan(ns, prefixes, allow):
    bad = []
    for f in sorted(glob.glob(os.path.join(ROOT, 'bot', 'i18n', '*', ns + '.json'))):
        loc = f.replace('\\', '/').split('/')[-2]
        data = json.load(open(f, encoding='utf-8'))
        for k, v in data.items():
            if k in allow or not isinstance(v, str) or not k.startswith(prefixes):
                continue
            m = BANNED.search(v)
            if m:
                bad.append('%s %s «%s»' % (loc, k, m.group(0)))
    return bad


print('Câu báo lỗi người dùng nhìn thấy không chứa thông tin kỹ thuật')
bad = scan('app', APP_PREFIXES, APP_ALLOW)
check(not bad, 'app.json: không có mã HTTP, TTS, JSON, tên model, chi tiết lỗi thô', '; '.join(bad[:6]))
bad = scan('bot', BOT_PREFIXES, BOT_ALLOW)
check(not bad, 'bot.json: thông báo của máy chủ cục bộ/audio/Luyện nghe/nhập sao lưu không có chi tiết kỹ thuật', '; '.join(bad[:6]))

src = open(os.path.join(ROOT, 'pyshims', 'app_runtime.py'), encoding='utf-8').read()
check("'message': f'{type(exc).__name__}" not in src, 'lỗi bất ngờ của route không trả tên lớp lỗi/nội dung Python cho người dùng')
check("tr('bot.lesson_web.unexpected')" in src, 'lỗi bất ngờ của route dùng câu chung có dịch')
check(not re.search(r"tr\('bot\.app_runtime\.(check_import_file|import_db)\.(?!nhap_du_lieu_loi_va_khoi)[a-z_]+'\)\s*%", src), 'nhập sao lưu không nối chi tiết lỗi vào câu báo')

print('\n%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
