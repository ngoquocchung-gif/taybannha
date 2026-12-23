#!/usr/bin/env python3
import importlib
import sqlite3
import sys
import tempfile
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(APP / 'bot'))
sys.modules.setdefault('dotenv', types.SimpleNamespace(load_dotenv=lambda *a, **k: None))
passed = failed = 0


def check(ok, msg, got=None):
    global passed, failed
    passed, failed = passed + bool(ok), failed + (not ok)
    print(('  ✓ ' if ok else '  ✗ ') + msg, '' if ok or got is None else got)


def seg(seq, source, translation, a='es-MX', b='vi'):
    return {'seq': seq, 'source': source, 'translation': translation, 'source_language': a, 'target_language': b}


with tempfile.TemporaryDirectory() as tmp:
    H = importlib.import_module('system.translator_history')
    H.DB_PATH = Path(tmp) / 'v.db'
    H.save_session(1, [seg(0, 'La cita es a las tres y cuarto de la tarde', 'Cuộc hẹn lúc 15 giờ 15')], 'a')
    H.save_session(1, [seg(0, 'x', 'y'), seg(1, 'Tôi tên là Ana', 'Me llamo Ana', 'vi', 'es-MX')], 'a')
    H.save_session(1, [seg(0, 'Hola', 'Xin chào')], 'b')
    H.save_session(2, [seg(0, 'secreto', 'bí mật')], 'c')
    rows = H.list_sessions(1)
    a = next(x for x in rows if x['id'] == 'a')
    check([x['id'] for x in rows] == ['b', 'a'] and len(a['segments']) == 2, 'mỗi người chỉ thấy lịch sử của mình, mới nhất trước', rows)
    check(a['segments'][0]['translated_text'] == 'Cuộc hẹn lúc 15 giờ 15' and a['segments'][0]['target_language'] == 'vi', 'giữ nguyên câu đã lưu, lưu lại không ghi đè')
    check(set(a) == {'id', 'started_at', 'segments'}, 'không lưu thống kê, âm thanh hay thông tin máy', set(a))
    bad = [seg(0, '', 'y'), seg(1, 'x', ''), seg(2, 'x', 'y', 'es-MX', 'es-MX'), seg(3, 'x', 'y', '<b>', 'vi'), {'seq': 'q'}, 5, seg(True, 'x', 'y')]
    check(H.save_session(1, bad, 'z')['saved'] == 0 and len(H.list_sessions(1)) == 2, 'bỏ câu trống, sai ngôn ngữ, sai kiểu')
    check(H.save_session(2, [seg(0, 'm', 'n')], 'a')['session_id'] != 'a' and len(next(x for x in H.list_sessions(1) if x['id'] == 'a')['segments']) == 2, 'không ghi được vào cuộc của người khác')
    check(H.delete_sessions(2, 'a') == 0 and H.delete_sessions(1, 'a') == 1 and [x['id'] for x in H.list_sessions(1)] == ['b'], 'xóa đúng một cuộc, không xóa được của người khác')
    H.delete_sessions(1)
    with sqlite3.connect(H.DB_PATH) as conn:
        left = conn.execute('SELECT COUNT(*) FROM translation_segments WHERE chat_id=1').fetchone()[0]
    check(not H.list_sessions(1) and not left and H.list_sessions(2), 'xóa toàn bộ: hết cả câu chữ, người khác không bị ảnh hưởng')

shared = [p.name for p in (APP / 'bot' / 'system').glob('*.py') if 'translation_se' in p.read_text(encoding='utf-8') and p.name != 'translator_history.py']
check(not shared, 'không phần nào khác đọc bảng phiên dịch (không vào kho bài, không vào hồ sơ học)', shared)
print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
