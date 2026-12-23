#!/usr/bin/env python3
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
TMP = Path(tempfile.mkdtemp(prefix='v6l10n_'))
sys.dont_write_bytecode = True
sys.path[:0] = [str(APP / 'bot'), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))

import logging
logging.disable(logging.CRITICAL)
from system import config, learner

learner.DB_PATH = TMP / 'test.db'
config.GEMINI_KEYS = []

from system import i18n, vocab6000 as v6, vocab6000_ai as vai, vocab6000_l10n as l10n

U = 1000001
passed = failed = 0


def check(ok, msg):
    global passed, failed
    if ok:
        passed += 1
    else:
        failed += 1
    print(('  ✓ ' if ok else '  ✗ ') + msg)


calls = []


def fake(prompt):
    items = json.loads(re.search(r'Items:\n(\[.*?\])\nReturn', prompt, re.S).group(1))
    lang = i18n.support()
    calls.append((lang, len(items), prompt))
    if 'i' in items[0]:
        return {'items': [{'i': x['i'], 'out': f'{lang}-out-{x["i"]}'} for x in items]}
    return {'items': [{'id': x['id'], 'meaning': f'{lang}-{x["word"]}', 'other': ['x'], 'note': f'{lang}-note', 'example': f'{lang}-ex'} for x in items]}


def progress():
    c = v6._conn()
    try:
        return {t: [tuple(r) for r in c.execute(f'SELECT * FROM {t} ORDER BY 1, 2')] for t in ('v6_progress', 'v6_daily', 'v6_settings')}
    finally:
        c.close()


def source_hash():
    return sorted((p.name, p.stat().st_size, p.read_bytes()[:200]) for p in (APP / 'bot' / 'webapp' / 'vocab6000' / 'data' / 'vocabulary').glob('*.json'))


ids = list(v6.index())[:5]
before_source = source_hash()
v6.review(U, ids[0], 'good')
v6.review(U, ids[1], 'again')
snapshot = progress()

print('Test 6 – fr → ja → fr')
i18n.set_locale('fr')
fr = l10n.ensure(U, ids, generate=fake)
check(len(calls) == 1 and set(fr['words']) == set(ids), 'tiếng Pháp: tạo đúng 5 mục trong 1 lượt AI')
check('French' in calls[0][2], 'prompt yêu cầu viết bằng tiếng Pháp')
word = v6.word(ids[0])
check(l10n.meaning(word) == f'fr-{word["word"]}', 'nghĩa hiển thị là tiếng Pháp')

i18n.set_locale('ja')
check(l10n.meaning(word) == '', 'đổi sang tiếng Nhật: không dùng nhầm cache tiếng Pháp')
l10n.ensure(U, ids, generate=fake)
check(len(calls) == 2 and l10n.meaning(word) == f'ja-{word["word"]}', 'tiếng Nhật: tạo thêm 1 lượt, cache riêng')

i18n.set_locale('fr')
again = l10n.ensure(U, ids, generate=fake)
check(len(calls) == 2, 'quay lại tiếng Pháp: không gọi AI nữa')
check(again['words'] == fr['words'], 'quay lại tiếng Pháp: dùng đúng cache cũ')
check(progress() == snapshot, 'tiến độ, lịch ôn và cài đặt không đổi')
check(v6.word(ids[0]) == word and source_hash() == before_source, 'dữ liệu nguồn tiếng Việt không bị ghi đè')

print('Ngôn ngữ nguồn, giới hạn lô, tên chủ đề')
i18n.set_locale('vi')
check(l10n.meaning(word) == word['meaning_vi'] and l10n.ensure(U, ids, generate=fake) == {'words': {}, 'texts': {}} and len(calls) == 2,
      'tiếng Việt dùng dữ liệu sẵn, không gọi AI')
i18n.set_locale('fr')
try:
    l10n.ensure(U, list(v6.index())[:l10n.BATCH + 1], generate=fake)
    check(False, 'quá 20 mục bị từ chối')
except ValueError:
    check(len(calls) == 2, 'quá 20 mục bị từ chối, không gọi AI')
check(l10n.try_ensure(U, list(v6.index())[:25], generate=fake) == '' and [c[1] for c in calls[2:]] == [15, 5],
      '25 mục được chia lô, chỉ tạo phần chưa có')
topic = v6.topics()['topics'][0]
check(l10n.topic_label(topic) == str(topic['name_en']).capitalize(), 'chủ đề chưa dịch → hiện tên tiếng Anh')
l10n.ensure(U, texts=[(topic['name_vi'], topic['name_en'])], generate=fake)
check(l10n.topic_label(topic) == 'fr-out-0', 'chủ đề đã dịch → hiện bản cache')

print('Test 8 – offline')
n = len(calls)
check(l10n.meaning(word) == f'fr-{word["word"]}' and set(l10n.ensure(U, ids)['words']) == set(ids), 'offline: nội dung đã cache vẫn xem được')
uncached = list(v6.index())[40]
try:
    l10n.ensure(U, [uncached])
    check(False, 'offline: mục chưa cache báo lỗi')
except vai.Unavailable as exc:
    check(bool(str(exc)) and 'vocab6000_l10n' not in str(exc), 'offline: mục chưa cache báo lỗi đã bản địa hóa')
check(l10n.meaning(v6.word(uncached)) == '', 'offline: mục chưa cache không hiện tiếng Việt thay thế')
check(bool(l10n.try_ensure(U, [uncached])) and len(calls) == n, 'try_ensure trả thông báo, không ném lỗi')


def broken(prompt):
    raise OSError('network down')


try:
    l10n.ensure(U, [uncached], generate=broken)
    check(False, 'lỗi mạng → Unavailable')
except vai.Unavailable:
    check(l10n.entry(uncached) is None, 'lỗi mạng → Unavailable, không lưu mục rỗng')

print('Xóa cache bản dịch')
removed = l10n.clear('fr')
check(removed == 26 and not l10n.cached('fr')['words'], 'xóa cache tiếng Pháp')
check(set(l10n.cached('ja')['words']) == set(ids), 'cache tiếng Nhật còn nguyên')
check(progress() == snapshot, 'xóa cache không đụng tiến độ')

print('l10n.js (WebApp)')
node = r'''
import fs from 'node:fs';
const calls = [];
const store = {
  initData: 'x',
  server: { fr: {}, ja: {} },
  async api(path, opts) {
    if (!opts) return { words: { ...this.server[new URLSearchParams(path.split('?')[1]).get('lang')] }, texts: {}, sounds: [] };
    const body = JSON.parse(opts.body);
    calls.push([body.lang, body.words.length]);
    const words = Object.fromEntries(body.words.map((id) => [id, { meaning: body.lang + '-' + id }]));
    Object.assign(this.server[body.lang], words);
    return { words, texts: {} };
  },
};
globalThis.window = { AppI18n: { support: () => 'fr', t: (k) => k, lazy: (o) => o } };
const { L10n } = await import(process.argv[1] + '/l10n.js');
const ids = Array.from({ length: 23 }, (_, i) => 'w' + i);
const out = {};
await L10n.init(store, 'fr');
await L10n.ensure({ words: ids });
out.first = calls.map((c) => c[1]);
await L10n.init(store, 'ja');
out.ja_before = L10n.meaning({ id: 'w0', meaning_vi: 'vi' });
await L10n.ensure({ words: ['w0'] });
await L10n.init(store, 'fr');
const n = calls.length;
await L10n.ensure({ words: ids });
out.reused = calls.length === n;
out.meaning = L10n.meaning({ id: 'w0', meaning_vi: 'vi' });
await L10n.init({ initData: '' }, 'fr');
out.offline = [await L10n.ensure({ words: ['w0'] }), L10n.meaning({ id: 'w0', meaning_vi: 'vi' }), L10n.label({ id: 'w0' })];
await L10n.init(store, 'vi');
out.vi = L10n.meaning({ id: 'w0', meaning_vi: 'vi' });
console.log(JSON.stringify(out));
'''
web = TMP / 'modules'
shutil.copytree(APP / 'bot' / 'webapp' / 'vocab6000' / 'modules', web)
(web / 'package.json').write_text('{"type":"module"}')
run = subprocess.run(['node', '--input-type=module', '-e', node, str(web)], capture_output=True, text=True, timeout=60)
if run.returncode:
    check(False, 'chạy l10n.js trong Node: ' + run.stderr[-600:])
else:
    res = json.loads(run.stdout.strip().splitlines()[-1])
    check(res['first'] == [20, 3], 'WebApp gửi tối đa 20 mục mỗi lượt')
    check(res['ja_before'] == '' and res['reused'] and res['meaning'] == 'fr-w0', 'WebApp fr → ja → fr: dùng lại cache, không gọi lại AI')
    check(res['offline'] == [False, '', 'v6.l10n.no_meaning'], 'WebApp offline chưa có cache → nhãn "chưa có nghĩa"')
    check(res['vi'] == 'vi', 'WebApp tiếng Việt dùng meaning_vi')

shutil.rmtree(TMP, ignore_errors=True)
print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
