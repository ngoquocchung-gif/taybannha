#!/usr/bin/env python3
import json
import re
import sys
import unicodedata
from pathlib import Path

import build

APP = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(APP / 'bot'))
from system import es_content

LIMITS = {'title': 30, 'short': 80, 'full': 4000}
CLAIMS = re.compile(r'\bbest\b|number one|#1|top[- ]rated|guarantee|certified|fluent in|100%|tốt nhất|số một|cam kết|6[.,]?000|IELTS|TOEIC|SAT\b', re.I)


def facts():
    sounds, vocab = es_content.load('sounds'), es_content.load('vocab')
    return {'lessons': len(es_content.lessons()), 'grammar': len(es_content.load('grammar')['topics']), 'verbs': len(es_content.load('verbs')['verbs']), 'sounds': len(sounds['sounds']), 'readings': len(sounds['readings']),
            'words': vocab['count'], 'days': len(vocab['days']), 'topics': len(es_content.load('topics')['topics']), 'minutes': build.PRODUCT['free']['freeTeacherMin'], 'career': len(es_content.load('career')['lessons'])}


def listing():
    known, out = facts(), {}
    for lang, text in json.loads((APP / 'store/listing.json').read_text(encoding='utf-8')).items():
        out[lang] = {'title': build.PRODUCT['titles'][lang], 'short': text['short'], 'full': '\n'.join(text['full']).format(**known)}
        out[lang] = {k: unicodedata.normalize('NFC', v) for k, v in out[lang].items()}
    return out


def problems(texts, words=None):
    bad, real = [], str(words if words is not None else facts()['words'])
    for lang, text in texts.items():
        bad += [f'{lang}/{k}: {len(text[k])} ký tự, tối đa {n}' for k, n in LIMITS.items() if not 0 < len(text[k]) <= n]
        bad += [f'{lang}/{k}: lời hứa không kiểm chứng được "{m.group(0)}"' for k in LIMITS if (m := next((x for x in CLAIMS.finditer(text[k]) if re.sub(r'[.,]', '', x.group(0)) != real), None))]
    return bad


def pending():
    vocab, course = es_content.load('vocab'), json.loads((APP / 'bot/content/es/course.json').read_text(encoding='utf-8'))
    out = [f'{name}: chưa đặt' for name, needed, ready in build.release_config() if needed and not ready]
    if not vocab['reviewed']:
        out.append(f"{vocab['count']} mục từ vựng: chưa có người bản ngữ duyệt")
    out += [f"lộ trình {x['level']}: chưa có giáo viên duyệt, {'vẫn hiện kèm lời báo' if build.PRODUCT['showUnreviewedCourse'] else 'không đóng vào bản công khai'}" for x in course['levels'] if not x['reviewed']]
    return out


def main():
    texts = listing()
    if '--listing' in sys.argv:
        for lang, text in texts.items():
            print(f"===== {lang}\n{text['title']}\n\n{text['short']}\n\n{text['full']}\n")
        return 0
    print(f"Giai đoạn: {build.PRODUCT['stage']}")
    for name, needed, ready in build.release_config():
        print(f"  {'đã đặt ' if ready else 'thiếu  ' if needed else 'tắt    '} {name}{'' if needed else ' (không bắt buộc)'}")
    bad, wait = problems(texts), pending()
    for x in bad:
        print('✗ trang cửa hàng ' + x)
    for x in wait:
        print('… ' + x)
    print('Chưa sẵn sàng phát hành' if bad or wait else 'Phần kiểm được bằng máy đã đủ. Xem docs/RELEASE.md cho phần chủ dự án xác nhận.')
    return 1 if bad or wait else 0


if __name__ == '__main__':
    sys.exit(main())
