#!/usr/bin/env python3
import re
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(APP / 'bot'))
from system import error_taxonomy as tx, es_content

passed = failed = 0


def check(ok, msg, extra=''):
    global passed, failed
    passed += bool(ok)
    failed += not ok
    print(('  ✓ ' if ok else '  ✗ ') + msg + (f'  → {extra}' if not ok else ''))


for p in tx.PATTERNS:
    if p.example_wrong and p.id not in ('formality', 'false_friend', 'negation', 'object_pronoun', 'preterite_imperfect', 'subjunctive', 'ser_estar_trait'):
        got = tx.classify('', p.example_wrong, p.example_right)
        check(got == p.id, f'{p.example_wrong} → {p.example_right}: {p.id}', got)
for wrong, right, want in (('Soy veinte años', 'Tengo veinte años', 'ser_tener_age'), ('Mi hermana es ocho años', 'Mi hermana tiene ocho años', 'ser_tener_age'), ('Tu es alto', 'Tú eres alto', None),
                           ('Yo hablo ayer', 'Yo hablé ayer', None), ('Quiero que vienes mañana', 'Quiero que vengas mañana', None), ('Nosotros quiero pan', 'Nosotros queremos pan', 'verb_person'), ('El hablo', 'El habló', None)):
    got = tx.classify('', wrong, right)
    check(got == want if want else got in (None, 'subjunctive', 'verb_tense', 'verb_person', 'accent_mark'), f'{wrong} → {right}: {want or "không bịa loại lỗi"}', got)
check(tx.classify('ser vs estar') == 'ser_estar_general' and tx.classify('gender agreement') == 'agreement_gender', 'nhãn chữ của AI về đúng nhóm')
blob = ' '.join(f'{p.id} {p.label} {" ".join(p.keywords)} {p.example_wrong} {p.example_right}' for p in tx.PATTERNS).lower()
check(not re.search(r'3sg|third.person|\bshe go|irregular|-ed\b|gerund|\bth sound|do/does', blob), 'không còn loại lỗi riêng của tiếng Anh như -s ngôi thứ ba')
codes = set(es_content.load('grading')['errors']) - {'verb_unknown', 'spelling_other', 'wrong_choice'}
check(codes <= set(tx.BY_ID), 'mã lỗi của bộ chấm và của gia sư dùng chung một bộ', codes - set(tx.BY_ID))
print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
