#!/usr/bin/env python3
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / 'bot' / 'webapp'
PHYSICAL = re.compile(r'(?<![-\w])(?:margin|padding|border)-(?:left|right)(?:-\w+)?\s*:|text-align\s*:\s*(?:left|right)\b|(?<=[;{"\s])(?:left|right)\s*:(?!\s*50%)(?=\s*[-\d])')
FOUR = re.compile(r'(?<![-\w])(?:margin|padding)\s*:\s*([^\s;{}"!]+) ([^\s;{}"!]+) ([^\s;{}"!]+) ([^\s;{}"!]+)\s*(?=[;}"!])')


def styles(path):
    text = path.read_text(encoding='utf-8')
    if path.suffix == '.css':
        return text
    blocks = re.findall(r'<style[^>]*>(.*?)</style>', text, re.S)
    inline = ['"' + s + '"' for s in re.findall(r'style="([^"]*)"', text)]
    return '\n'.join(blocks + inline)


def main():
    bad = []
    files = sorted(WEB.glob('*.css')) + sorted(WEB.glob('*.html')) + sorted((WEB / 'vocab6000' / 'assets' / 'css').glob('*.css'))
    for path in files:
        css = styles(path)
        bad += [f'{path.name}: {m.group(0)}' for m in PHYSICAL.finditer(css)]
        bad += [f'{path.name}: {m.group(0)}' for m in FOUR.finditer(css) if m.group(2) != m.group(4)]
    for line in bad:
        print('❌', line)
    print(f'{len(files)} file giao diện, {len(bad)} thuộc tính vật lý trái/phải')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
