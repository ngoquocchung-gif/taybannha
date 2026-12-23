#!/usr/bin/env python3
import json
import sys
import time
import zipfile
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
WWW = APP / 'www'
OUT = APP / 'test-shots' / 'measure.json'


def size_of(p):
    if p.is_file():
        return p.stat().st_size, 1
    files = [f for f in p.rglob('*') if f.is_file()]
    return sum(f.stat().st_size for f in files), len(files)


def main():
    label = sys.argv[sys.argv.index('--label') + 1] if '--label' in sys.argv else 'run'
    if not (WWW / 'bot.zip').exists():
        sys.exit('Chưa có www/bot.zip: chạy python3 tools/build.py bot trước.')
    total, nfiles = size_of(WWW)
    bz = WWW / 'bot.zip'
    with zipfile.ZipFile(bz) as z:
        infos = z.infolist()
        v6 = [i for i in infos if '/vocab6000/data/' in i.filename]
        bot_zip = {'bytes': bz.stat().st_size, 'files': len(infos),
                   'unpacked_bytes': sum(i.file_size for i in infos),
                   'vocab6000_data_files': len(v6), 'vocab6000_data_unpacked_bytes': sum(i.file_size for i in v6)}
    pyo = {f.name: f.stat().st_size for f in sorted((WWW / 'vendor' / 'pyodide').glob('*'))}
    v6b, v6n = size_of(WWW / 'webapp' / 'vocab6000' / 'data') if (WWW / 'webapp' / 'vocab6000' / 'data').exists() else (0, 0)
    res = {'label': label, 'time': time.strftime('%Y-%m-%d %H:%M:%S'),
           'www': {'bytes': total, 'files': nfiles}, 'bot_zip': bot_zip,
           'pyodide': {'bytes': sum(pyo.values()), 'files': pyo},
           'webapp_vocab6000_data': {'bytes': v6b, 'files': v6n}}
    OUT.parent.mkdir(exist_ok=True)
    hist = []
    if OUT.exists():
        try:
            old = json.loads(OUT.read_text(encoding='utf-8'))
            hist = old.get('history', []) if isinstance(old, dict) else []
        except Exception:
            hist = []
    hist = [h for h in hist if h.get('label') != label] + [res]
    OUT.write_text(json.dumps({'latest': res, 'history': hist}, ensure_ascii=False, indent=1), encoding='utf-8')
    mb = lambda b: f'{b / 1e6:.2f} MB'
    print(f'[measure] {label}: www {mb(total)} ({nfiles} file) | bot.zip {mb(bot_zip["bytes"])} '
          f'({bot_zip["files"]} file, giải nén {mb(bot_zip["unpacked_bytes"])}, 6000 từ trong zip {mb(bot_zip["vocab6000_data_unpacked_bytes"])}) | '
          f'pyodide {mb(res["pyodide"]["bytes"])} | www/webapp/vocab6000/data {mb(v6b)} ({v6n} file)')
    return res


if __name__ == '__main__':
    main()
