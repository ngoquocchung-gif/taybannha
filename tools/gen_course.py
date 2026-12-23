#!/usr/bin/env python3
import json
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
OUT = APP / 'bot' / 'content' / 'es' / 'course.json'
LANGS = ('vi', 'en', 'fr', 'pt-BR', 'es')
LEVELS = ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')
MIN_WORDS = dict(zip(LEVELS, (2, 4, 7, 7, 9, 9)))
FINAL_WORDS = dict(zip(LEVELS, (8, 12, 25, 28, 30, 45)))
SIZES = {'L': 1, 'G': 6, 'R': 3, 'S': 9, 'T': 1, 'Q': 8, 'F': 15}


def tri(cells):
    return dict(zip(LANGS, cells))


def choice(ident, prompt, cells, turn):
    spot = turn % 3
    wrong = cells[1:]
    return {'id': ident, 'mode': 'choice', 'prompt': prompt, 'choices': wrong[:spot] + [cells[0]] + wrong[spot:], 'correct': spot}


def task(ident, cells, words):
    groups = [[k.lstrip() for k in g.split(';') if k.strip()] for g in cells[7].split(' + ')]
    return {'id': ident, 'mode': 'keys', 'selfCheck': True, 'prompt': tri(cells[:5]), 'model': cells[5], 'alt': cells[6], 'keys': groups, 'min': words, 'cue': {'es': cells[8]}}


def build(text):
    levels, cur, goal = [], None, None
    for no, line in enumerate(text.splitlines(), 1):
        if not line.strip() or line.startswith('#'):
            continue
        kind, body = line.split(' ', 1)
        cells = [body] if kind == 'T' else [x.strip() for x in body.split(' | ')]
        if len(cells) != SIZES.get(kind) or not all(cells):
            raise ValueError(f'dòng {no}: {kind} có {len(cells)} ô')
        if kind == 'L':
            cur = {'level': cells[0], 'reviewed': False, 'goals': []}
            levels.append(cur)
        elif kind == 'G':
            goal = {'id': f"{cur['level'].lower()}-{cells[0]}", 'title': tri(cells[1:]), 'tasks': []}
            cur['goals'].append(goal)
        elif kind == 'R':
            goal['pick'] = choice(goal['id'] + ':r', goal['title'], cells, len(cur['goals']))
        elif kind == 'S':
            goal['tasks'].append(task(f"{goal['id']}:s{len(goal['tasks']) + 1}", cells, MIN_WORDS[cur['level']]))
        elif kind == 'T':
            cur['text'] = [x.strip() for x in body.split(' // ')]
        elif kind == 'Q':
            cur['question'] = choice(cur['level'].lower() + ':q', tri(cells[:5]), cells[5:], len(levels))
        elif kind == 'F':
            cur['final'] = {**task(cur['level'].lower() + ':f', cells, FINAL_WORDS[cur['level']]), 'fail': cells[9], 'why': tri(cells[10:])}
    return {'schemaVersion': 1, 'version': 1, 'source': 'Vozneli tự soạn 12/2026 theo khung đề xuất nội bộ. Chưa có giáo viên bản ngữ duyệt. Không gắn với kỳ thi hay chứng chỉ nào.', 'rights': 'Vozneli', 'levels': levels}


def main():
    text = json.dumps(build((APP / 'tools' / 'course_src' / 'mcer.txt').read_text(encoding='utf-8')), ensure_ascii=False, indent=1) + '\n'
    if '--check' in sys.argv:
        sys.exit(0 if OUT.read_text(encoding='utf-8') == text else 'course.json lệch bản nguồn: chạy python3 tools/gen_course.py')
    OUT.write_text(text, encoding='utf-8')
    for x in json.loads(text)['levels']:
        print(f"{x['level']}: {len(x['goals'])} mục tiêu, {sum(len(g['tasks']) for g in x['goals'])} tình huống, 1 bài đọc, 1 nhiệm vụ mới")


if __name__ == '__main__':
    main()
