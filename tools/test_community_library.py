#!/usr/bin/env python3
import copy
import json
import logging
import os
import sys
import tempfile
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(APP / 'bot'), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
os.chdir(APP / 'bot')
from system import config, learner
config.logger.setLevel(logging.CRITICAL)
learner.DB_PATH = Path(tempfile.mkdtemp()) / 'v.db'
learner._DB_INITIALIZED = False
learner.init_db()
from system import community_library as cl, lesson_factory as lf

FIX = json.loads((APP / 'tools' / 'fixtures' / 'ai_lesson.json').read_text(encoding='utf-8'))
results = []


def check(ok, msg, extra=''):
    results.append(bool(ok))
    print(('  ✓ ' if ok else '  ✗ ') + msg, '' if ok else extra)


def lesson(lang='vi', region='es-MX', ident='ai-1'):
    walk = lambda v: {k: walk(x) for k, x in v.items()} if isinstance(v, dict) else [walk(x) for x in v] if isinstance(v, list) else lang if v == '@@' else FIX['texts'][lang][v[1:]] if isinstance(v, str) and v.startswith('@') else v
    draft = walk(FIX['draft'])
    draft['targetLocale'] = region
    ok, why, made = lf.validate(draft, {'schema': 1, 'level': 'A1', 'target': 'es', 'targetLocale': region, 'support': lang, 'mode': 'support', 'topic': '', 'idea': 'market', 'icon': '🍅', 'brief': 'm'}, ident)
    assert ok, why
    return made


if len(sys.argv) > 1 and sys.argv[1] == '--payloads':
    print(json.dumps({'vi': cl.pack(lesson(), 'vi')[0], 'en': cl.pack(lesson('en', ident='ai-9'), 'en')[0], 'es': cl.pack(lesson('vi', 'es-ES'), 'vi')[0]}, ensure_ascii=False))
    sys.exit(0)

A, B = lesson(), lesson('en', ident='ai-2')
pa, why = cl.pack(A, 'vi')
pb, _ = cl.pack(B, 'en')
check(pa and pb and cl.canonical(pa['content']) == cl.canonical(pb['content']), 'cùng bài, hai ngôn ngữ giải thích: phần gốc giống hệt nhau', why)
check(set(pa['texts']) == set(pb['texts']) and pa['texts'] != pb['texts'] and pa['texts']['title'] == A['title']['vi'], 'phần giải thích tách riêng theo ngôn ngữ')
raw = cl.canonical(pa['content'])
check(not any(v in raw for k, v in pa['texts'].items() if not k.startswith('word:')) and not any(k in pa['content'] for k in ('lessonId', 'supports', 'jobId', 'createdAt', 'imageBlob', 'origin')), 'phần gốc không lẫn giải thích, mã bài trên máy hay ảnh')
check(cl.canonical(cl.pack(lesson('vi', 'es-ES'), 'vi')[0]['content']) != raw, 'bài của Tây Ban Nha là một bản gốc khác')
ID = 'es_mx_' + 'a' * 24
back = cl.unpack(ID, json.loads(json.dumps(pa['content'])), pa['texts'], 'vi', 1)
check(back['lessonId'] == 'com-' + ID and lf._slots(back) == lf._slots(A) and back['segments'] == A['segments'] and back['items'] == A['items'], 'ghép lại được đúng bài')
again, _ = cl.pack({**back, 'community': {'id': ID}}, 'vi')
check(cl.canonical(again['content']) == raw, 'tải về rồi đóng gói lại vẫn ra cùng một bản gốc')
check(lf.can_localize(back, 'en'), 'bài tải về có thể thêm giải thích bằng ngôn ngữ khác')


def changed(fn, src=A):
    x = copy.deepcopy(src)
    fn(x)
    return x


def turn(x, text):
    next(s for s in x['segments'] if s['kind'] == 'dialogue')['text'] = text


check(cl.pack(changed(lambda x: turn(x, 'Hello, how much is this please?')), 'vi')[0] is None, 'thoại bị sửa sau khi kiểm tra: không gửi')
english = changed(lambda x: [s.update(text='Hello there, how much is this one please?') for s in x['segments'] if s['kind'] == 'dialogue'])
english['fingerprint'] = lf.fingerprint(english)
check(cl.pack(english, 'vi') == (None, 'not_spanish'), 'bài tiếng Anh không được gửi')
name = changed(lambda x: x['title'].update(vi='Bài của Minh Khoa ở chợ'))
check(cl.pack(name, 'vi', ['Minh Khoa'])[1] == 'private_name' and cl.pack(A, 'vi', ['Minh Khoa'])[0], 'có tên người học thì không gửi')
for code, text in (('email', 'Viết cho an@gmail.com nhé'), ('secret', 'AIza' + 'x' * 30), ('phone', 'Gọi số 0912 345 678 nhé')):
    check(cl.pack(changed(lambda x: x['goal'].update(vi=text)), 'vi')[1] == 'private_' + code, 'chặn ' + code)
check(cl.pack(A, 'en') == (None, 'support') and cl.pack({**A, 'origin': 'local'}, 'vi')[0] is None and cl.pack(None, 'vi')[0] is None, 'thiếu giải thích, bài có sẵn, dữ liệu rỗng đều bị từ chối')
bad = []
for label, args in {'mã lạ': ('master_a1_x_000001', pa['content'], pa['texts'], 'vi'), 'thiếu câu': (ID, pa['content'], {k: v for k, v in pa['texts'].items() if k != 'goal'}, 'vi'), 'chèn mã': (ID, pa['content'], {**pa['texts'], 'goal': '<script>x</script>'}, 'vi'),
                    'đổi thoại': (ID, {**pa['content'], 'fingerprint': '0' * 24}, pa['texts'], 'vi'), 'tiếng Anh': (ID, {**pa['content'], 'target': 'en'}, pa['texts'], 'vi')}.items():
    try:
        cl.unpack(*args)
        bad.append(label)
    except ValueError:
        pass
check(not bad, 'nội dung tải về không hợp lệ bị từ chối', bad)
learner.set_user_identity(77, username=None, display_name='Thu Hà', full_name='Thu Hà')
check('Thu Hà' in cl.learner_names(77), 'biết tên người học để loại khỏi bài')

print(f'\n{sum(results)} passed, {len(results) - sum(results)} failed')
sys.exit(0 if all(results) else 1)
