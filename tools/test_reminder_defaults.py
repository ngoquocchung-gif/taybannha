#!/usr/bin/env python3
import json
import os
import shutil
import sys
import tempfile
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
BOT = APP / 'bot'
sys.path[:0] = [str(BOT), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
os.chdir(BOT)
from system import config, learner, vocab6000 as v6
import logging
config.logger.setLevel(logging.CRITICAL)

results = []


def check(ok, msg):
    results.append(bool(ok))
    print(('  ✓ ' if ok else '  ✗ ') + msg)


TMP = Path(tempfile.mkdtemp(prefix='rd1_'))
config.DATA_DIR = TMP / 'data'
config.TEMP_DIR = TMP / 'temp'
config.DATA_DIR.mkdir(parents=True)
config.TEMP_DIR.mkdir(parents=True)
learner.DB_PATH = config.DATA_DIR / 'vozneli.db'
learner._DB_INITIALIZED = False
learner.init_db()
v6._INIT = False

NEW, OFF, ON_CUSTOM = 910001, 910002, 910003

check(v6.get_push(NEW)['enabled'] is False, 'chưa có dòng lịch: get_push vẫn trả tắt (đường Telegram không đổi)')
check(v6.ensure_push_default(NEW) is True, 'máy mới: ensure_push_default tạo lịch mặc định')
p = v6.get_push(NEW)
check(p['enabled'] is True and p['time'] == '20:00', 'máy mới: nhắc từ mới mỗi ngày bật sẵn lúc 20:00')
check(v6.ensure_push_default(NEW) is False, 'gọi lại lần hai không tạo thêm, không ghi đè')

v6.set_push(OFF, False, '07:15')
check(v6.ensure_push_default(OFF) is False and v6.get_push(OFF)['enabled'] is False and v6.get_push(OFF)['time'] == '07:15',
      'người dùng đã tự tắt: giữ nguyên tắt và giờ đã chọn')

v6.set_push(ON_CUSTOM, True, '06:30')
check(v6.ensure_push_default(ON_CUSTOM) is False and v6.get_push(ON_CUSTOM)['time'] == '06:30',
      'người dùng đã chọn giờ riêng: giữ nguyên giờ đó')

v6.set_push(NEW, False)
check(v6.get_push(NEW)['enabled'] is False, 'sau khi bật sẵn, người dùng vẫn tắt được')
v6.ensure_push_default(NEW)
check(v6.get_push(NEW)['enabled'] is False, 'khởi động lại app không bật lại lịch người dùng đã tắt')

c = learner.db()
cols = {r[1]: r[4] for r in c.execute('PRAGMA table_info(user_settings)')}
c.close()
check(cols.get('notifications_enabled') == '1', 'nhắc ôn tập buổi tối: cột notifications_enabled mặc định 1')

src = (APP / 'pyshims' / 'app_runtime.py').read_text(encoding='utf-8')
check(src.count('vocab6000.ensure_push_default(LOCAL_USER_ID)') == 2, 'app_runtime gọi ensure_push_default ở boot và khi nhập sao lưu')

js = (APP / 'src' / 'app.js').read_text(encoding='utf-8')
check(js.count("|| { enabled: true, time: '20:00' }") == 2 and "p.push || { enabled: false" not in js,
      'RemindSheet: giá trị dự phòng của nhắc từ mới là bật lúc 20:00')

shutil.rmtree(TMP, ignore_errors=True)
print(f'\n{sum(results)} passed, {len(results) - sum(results)} failed')
sys.exit(0 if all(results) else 1)
