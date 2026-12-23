from __future__ import annotations

import difflib
import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache

from system import es_content


@dataclass(frozen=True)
class Pattern:
    id: str
    label: str
    error_type: str
    keywords: tuple
    example_wrong: str
    example_right: str


_P = Pattern
PATTERNS = (
    _P('ser_tener_age', 'age with tener', 'grammar', ('tener age', 'age with tener', 'tener for age'), 'Soy veinte años.', 'Tengo veinte años.'),
    _P('estar_ser_state', 'estar for a state right now', 'grammar', ('estar for state', 'state with estar', 'ser instead of estar'), 'Soy cansado.', 'Estoy cansado.'),
    _P('ser_estar_trait', 'ser for what someone is like', 'grammar', ('ser for trait', 'estar instead of ser'), 'Mi hermano está médico.', 'Mi hermano es médico.'),
    _P('ser_event_place', 'ser for where an event is', 'grammar', ('event location', 'ser for events'), 'La fiesta está en mi casa.', 'La fiesta es en mi casa.'),
    _P('estar_location', 'estar for location', 'grammar', ('location with estar', 'estar for location'), '¿Dónde es el baño?', '¿Dónde está el baño?'),
    _P('hay_estar', 'hay vs estar', 'grammar', ('hay/estar', 'hay vs estar', 'hay or estar', 'existential hay'), '¿Está un cajero cerca?', '¿Hay un cajero cerca?'),
    _P('ser_origin', 'ser de for origin', 'grammar', ('origin with ser', 'ser de'), 'Estoy de Vietnam.', 'Soy de Vietnam.'),
    _P('ser_estar_general', 'ser vs estar', 'grammar', ('ser/estar', 'ser vs estar', 'ser or estar', 'ser and estar'), '', ''),
    _P('llamarse_form', 'me llamo (names)', 'grammar', ('llamarse', 'me llamo'), 'Me llamo es Lan.', 'Me llamo Lan.'),
    _P('agreement_gender', 'gender agreement', 'grammar', ('gender agreement', 'masculine/feminine', 'wrong gender', 'noun gender', 'adjective gender'), 'una café', 'un café'),
    _P('agreement_number', 'number agreement', 'grammar', ('number agreement', 'singular/plural', 'plural agreement', 'plural'), 'los libro', 'los libros'),
    _P('gustar_number', 'gusta / gustan', 'grammar', ('gustar', 'gusta/gustan'), 'Me gusta los perros.', 'Me gustan los perros.'),
    _P('verb_person', 'verb ending for the person', 'grammar', ('verb person', 'person agreement', 'subject-verb agreement', 'subject verb agreement', 'wrong person', 'conjugation'),
       'Yo quiere un té.', 'Yo quiero un té.'),
    _P('verb_tense', 'verb tense', 'tense', ('verb tense', 'wrong tense', 'past tense', 'tense'), 'Ayer voy al mercado.', 'Ayer fui al mercado.'),
    _P('preterite_imperfect', 'indefinido vs imperfecto', 'tense', ('preterite/imperfect', 'preterite vs imperfect', 'indefinido', 'imperfecto', 'imperfect'),
       'De niño, fui a la playa todos los veranos.', 'De niño, iba a la playa todos los veranos.'),
    _P('subjunctive', 'subjunctive after querer que', 'grammar', ('subjunctive', 'subjuntivo'), 'Quiero que vienes.', 'Quiero que vengas.'),
    _P('por_para', 'por vs para', 'preposition', ('por/para', 'por vs para', 'por or para'), 'Este regalo es por ti.', 'Este regalo es para ti.'),
    _P('personal_a', 'personal a', 'preposition', ('personal a',), 'Veo Ana.', 'Veo a Ana.'),
    _P('contraction', 'al / del', 'preposition', ('al/del', 'contraction'), 'Voy a el banco.', 'Voy al banco.'),
    _P('preposition_general', 'prepositions', 'preposition', ('preposition', 'prepositions'), '', ''),
    _P('article_missing', 'missing article', 'article', ('missing article', 'article missing', 'no article'), 'Farmacia está cerca.', 'La farmacia está cerca.'),
    _P('article_extra', 'extra article', 'article', ('extra article', 'unnecessary article', 'article'), 'Soy un estudiante.', 'Soy estudiante.'),
    _P('adjective_position', 'adjective after the noun', 'word_order', ('adjective position', 'adjective order', 'noun adjective order'), 'un frío café', 'un café frío'),
    _P('negation', 'no before the verb', 'sentence_structure', ('negation', 'negative form', 'no before the verb'), 'Yo quiero no café.', 'No quiero café.'),
    _P('object_pronoun', 'object pronouns', 'grammar', ('object pronoun', 'lo/le', 'direct object pronoun', 'pronoun placement'), 'Quiero lo comprar.', 'Quiero comprarlo.'),
    _P('reflexive', 'reflexive verbs', 'grammar', ('reflexive',), 'Yo ducho por la mañana.', 'Me ducho por la mañana.'),
    _P('formality', 'tú vs usted', 'word_choice', ('formality', 'tú/usted', 'tu/usted', 'register'), '', ''),
    _P('accent_mark', 'missing accent mark', 'other', ('accent mark', 'missing accent', 'tilde'), 'Si, gracias.', 'Sí, gracias.'),
    _P('enye', 'ñ is a different letter', 'other', ('ñ', 'enye', 'n/ñ'), 'ano', 'año'),
    _P('diaeresis', 'ü in güe / güi', 'other', ('ü', 'diaeresis', 'diéresis'), 'pinguino', 'pingüino'),
    _P('false_friend', 'false friends', 'word_choice', ('false friend', 'false cognate'), 'Estoy embarazada por mi error.', 'Me da vergüenza mi error.'),
    _P('word_choice_general', 'word choice', 'word_choice', ('word choice', 'wrong word', 'vocabulary choice', 'word-choice'), '', ''),
    _P('unnatural_phrasing', 'unnatural or literal phrasing', 'unnatural_expression', ('unnatural', 'literal', 'direct translation', 'awkward', 'not idiomatic'), '', ''),
    _P('sentence_fragment', 'incomplete sentence', 'sentence_structure', ('fragment', 'run-on', 'incomplete sentence'), '', ''),
    _P('pron_r_rr', 'pronunciation: r / rr', 'pronunciation', ('r/rr', 'rolled r', 'trill', 'rr sound'), '', ''),
    _P('pron_vowels', 'pronunciation: vowel sounds', 'pronunciation', ('vowel',), '', ''),
    _P('pron_consonants', 'pronunciation: consonant sounds', 'pronunciation', ('consonant sound', 'consonant'), '', ''),
    _P('word_stress', 'word stress', 'word_stress', ('word stress', 'syllable stress'), '', ''),
    _P('sentence_stress', 'rhythm and intonation', 'sentence_stress', ('sentence stress', 'rhythm', 'intonation', 'linking', 'connected speech'), '', ''),
    _P('pron_general', 'pronunciation: other', 'pronunciation', ('pronunciation',), '', ''),
    _P('listening_detail', 'listening: missed key details', 'listening_comprehension', ('listening comprehension', 'misheard', 'misunderstood the question', 'did not catch'), '', ''),
)

BY_ID = {p.id: p for p in PATTERNS}
BY_LABEL = {p.label.lower(): p for p in PATTERNS}
GENERIC = {'preposition_general', 'word_choice_general', 'unnatural_phrasing', 'pron_general', 'article_extra', 'verb_tense', 'agreement_number'}
PRON_TYPE_IDS = {
    'final_consonant': 'pron_consonants', 'consonant_cluster': 'pron_consonants', 'vowel': 'pron_vowels', 'consonant': 'pron_consonants',
    'word_stress': 'word_stress', 'sentence_stress': 'sentence_stress', 'intonation': 'sentence_stress', 'connected_speech': 'sentence_stress',
    'other': 'pron_general',
}
PREPOSITIONS = {'a', 'de', 'en', 'con', 'para', 'por', 'sin', 'desde', 'hasta', 'sobre', 'entre'}
AGE = re.compile(r'\baños?\b')


@lru_cache(maxsize=1)
def _forms():
    index = {}
    for verb, tenses in es_content.load('verbs')['verbs'].items():
        for tense, forms in tenses.items():
            if isinstance(forms, list):
                for person, form in enumerate(forms):
                    index.setdefault(form, set()).add((verb, tense, person))
    return index


@lru_cache(maxsize=1)
def _data():
    return es_content.load('grading')


def _tokens(text) -> list:
    return re.findall(r'[^\W_]+', unicodedata.normalize('NFC', str(text or '')).lower())


def _norm_label(text) -> str:
    return ' '.join(str(text or '').lower().replace('_', ' ').split())


def _fold(text, marks):
    return unicodedata.normalize('NFC', ''.join(c for c in unicodedata.normalize('NFD', text) if c not in marks))


def _spelling(x, y):
    if _fold(x, '\u0301') == _fold(y, '\u0301'):
        return 'accent_mark'
    if _fold(x, '\u0303') == _fold(y, '\u0303'):
        return 'enye'
    return 'diaeresis' if _fold(x, '\u0308') == _fold(y, '\u0308') else None


def _verbs(word):
    return {v for v, _t, _p in _forms().get(word, ())}


def _copula(x, y, right, joined):
    if 'ser' in _verbs(x) and 'tener' in _verbs(y) and AGE.search(joined):
        return 'ser_tener_age'
    if y == 'hay' and 'estar' in _verbs(x) or x == 'hay' and 'estar' in _verbs(y):
        return 'hay_estar'
    if 'ser' in _verbs(x) and 'estar' in _verbs(y):
        return 'estar_location' if right[0] == 'dónde' or 'en' in right[right.index(y):] else 'estar_ser_state'
    if 'estar' in _verbs(x) and 'ser' in _verbs(y):
        after = right[right.index(y) + 1:]
        return 'ser_origin' if after[:1] == ['de'] else 'ser_event_place' if after[:1] == ['en'] else 'ser_estar_trait'
    return None


def _replace_rule(x, y, right, joined):
    found = _copula(x, y, right, joined)
    if found:
        return found
    if x == 'yo' and y == 'me':
        return 'reflexive'
    if {x, y} == {'por', 'para'}:
        return 'por_para'
    if {x, y} <= PREPOSITIONS:
        return 'preposition_general'
    if x in ('gusta', 'gustan', 'encanta', 'encantan') and y in ('gusta', 'gustan', 'encanta', 'encantan'):
        return 'gustar_number'
    articles = _data()['articles']
    if x in articles and y in articles:
        return 'agreement_gender' if articles[x][0] != articles[y][0] else 'agreement_number'
    for row in _data()['adjectives']:
        if x in row and y in row:
            return 'agreement_gender' if (row.index(x) % 2) != (row.index(y) % 2) else 'agreement_number'
    spelled = _spelling(x, y)
    shared = _verbs(x) & _verbs(y)
    if shared:
        a, b = ({t for v, t, _p in _forms()[w] if v in shared} for w in (x, y))
        if a & b:
            return 'verb_person'
        if 'subjunctive' in b:
            return 'subjunctive'
        return 'preterite_imperfect' if {'preterite', 'imperfect'} <= a | b else 'verb_tense'
    if spelled:
        return spelled
    if y in (x + 's', x + 'es') or x in (y + 's', y + 'es'):
        return 'agreement_number'
    return None


def _diff_rule(wrong: str, right: str) -> str | None:
    w, c = _tokens(wrong), _tokens(right)
    if not w or not c or w == c:
        return None
    joined = ' '.join(c)
    if re.search(r'\b(a|de) el\b', ' '.join(w)) and re.search(r'\b(al|del)\b', joined):
        return 'contraction'
    if 'llamo' in w and 'llamo' in c and ('es' in w or 'me' not in w):
        return 'llamarse_form'
    ops = [op for op in difflib.SequenceMatcher(None, w, c, autojunk=False).get_opcodes() if op[0] != 'equal']
    if sorted(w) == sorted(c):
        return 'adjective_position' if any(t in row for row in _data()['adjectives'] for t in c) else None
    if len(ops) != 1:
        return None
    tag, i1, i2, j1, j2 = ops[0]
    removed, added = w[i1:i2], c[j1:j2]
    if tag == 'replace' and len(removed) == 1 and len(added) == 1:
        return _replace_rule(removed[0], added[0], c, joined)
    word = (added or removed)[0] if tag in ('insert', 'delete') and len(added or removed) == 1 else ''
    if word in _data()['articles']:
        return 'article_missing' if tag == 'insert' else 'article_extra'
    if word == 'a' and tag == 'insert':
        return 'personal_a'
    if word in PREPOSITIONS:
        return 'preposition_general'
    return 'reflexive' if word in ('me', 'te', 'se', 'nos', 'os') and tag == 'insert' else None


def _keyword_rule(label: str) -> str | None:
    norm = _norm_label(label)
    text = f' {norm} '
    best, best_len, generic, generic_len = None, 0, None, 0
    for p in PATTERNS:
        for k in p.keywords:
            hit = (f' {k} ' in text) if re.fullmatch(r'[a-z ]+', k) else (k in text)
            if not hit:
                continue
            if p.id in GENERIC:
                if len(k) > generic_len:
                    generic, generic_len = p.id, len(k)
            elif len(k) > best_len:
                best, best_len = p.id, len(k)
    if best:
        return best
    return generic if generic and len(norm) <= generic_len + 3 else None


def classify(label: str = '', wrong: str = '', corrected: str = '', error_type: str = '') -> str | None:
    norm = _norm_label(label)
    if norm in BY_LABEL:
        return BY_LABEL[norm].id
    if norm.replace(' ', '_') in BY_ID:
        return norm.replace(' ', '_')
    return _diff_rule(wrong, corrected) or _keyword_rule(label)


def get(pattern_id: str) -> Pattern | None:
    return BY_ID.get(str(pattern_id or ''))


def prompt_list(limit: int = 70) -> str:
    return '; '.join(p.label for p in PATTERNS[:limit])
