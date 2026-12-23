import re
import unicodedata

from system import es_content

PRONOUNS = ('yo', 'tú', 'él', 'ella', 'usted', 'nosotros', 'nosotras', 'vosotros', 'vosotras', 'ellos', 'ellas', 'ustedes')
DEFINITE = ('el', 'la', 'los', 'las')


def nfc(s):
    return unicodedata.normalize('NFC', str(s or ''))


def normalize(s):
    return re.sub(r'\s+', ' ', re.sub(r'[¿?¡!.,;:"“”«»()…\'‘’\-–—/]', ' ', nfc(s).lower())).strip()


def fold_acute(s):
    return unicodedata.normalize('NFC', re.sub('[\u0301\u0308]', '', unicodedata.normalize('NFD', nfc(s))))


def fold_all(s):
    return unicodedata.normalize('NFC', re.sub('[\u0300-\u036f]', '', unicodedata.normalize('NFD', nfc(s))))


class Compiler:
    def __init__(self, slots):
        self.slots = slots
        self.cache = {}

    def __call__(self, src, fold):
        key = (src, fold)
        if key not in self.cache:
            self.cache[key] = self._parse(src, fold)
        return self.cache[key]

    def _parse(self, src, fold):
        words, pos = set(), 0

        def put(phrase):
            out = ''
            for w in phrase.split(' '):
                words.add(w)
                out += ' ' + re.escape(fold_all(w) if fold else w)
            return out

        def alts(end):
            nonlocal pos
            out = ['']
            while pos < len(src) and src[pos] != end:
                c = src[pos]
                if c == ' ':
                    pos += 1
                elif c == '|':
                    pos += 1
                    out.append('')
                elif c in '[(':
                    pos += 1
                    inner = alts(']' if c == '[' else ')')
                    pos += 1
                    out[-1] += f'(?:{inner})' + ('?' if c == '[' else '')
                elif c == '{':
                    j = src.index('}', pos)
                    name = src[pos + 1:j]
                    pos = j + 1
                    out[-1] += '(?:' + '|'.join(put(x) for x in self.slots[name]) + ')'
                else:
                    j = pos
                    while j < len(src) and src[j] not in ' |[](){}':
                        j += 1
                    w = src[pos:j]
                    pos = j
                    out[-1] += ' [^ ]+' if w == '_' else put(w)
            return '|'.join(out)

        body = alts('')
        return re.compile(f'(?:{body})'), words


class Grader:
    def __init__(self, grading=None, verbs=None, bank=None):
        self.d = grading or es_content.load('grading')
        self.verbs = (verbs or es_content.load('verbs'))['verbs']
        bank = bank or es_content.load('bank')
        self.items, self.goals = bank['items'], bank['goals']
        self.compile = Compiler(self.d['slots'])
        self.nouns = {fold_all(w): v for w, v in self.d['nouns'].items()}
        self.forms = {}
        for verb, tenses in self.verbs.items():
            for tense, forms in tenses.items():
                if isinstance(forms, list):
                    for person, form in enumerate(forms):
                        self.forms.setdefault(form, []).append({'verb': verb, 'tense': tense, 'person': person})

    def _hit(self, p, text, fold):
        return self.compile(p, fold)[0].fullmatch(' ' + (fold_all(text) if fold else text))

    def _accepts(self, item, text):
        for fold in (False, True):
            for a in item.get('accept') or []:
                if self._hit(a['p'], text, fold):
                    return {'tag': a.get('tag') or '', 'p': a['p'], 'fold': fold}
        return None

    @staticmethod
    def _mark(found, fix):
        if fold_acute(found) != fold_acute(fix):
            return 'enye'
        return 'diaeresis' if 'ü' in fix and 'ü' not in found else 'accent_mark'

    def _accents(self, p, text):
        words = self.compile(p, False)[1]
        table = {fold_all(w): w for w in sorted(words) if fold_all(w) != w}
        out, fixed = [], []
        for t in text.split(' '):
            w = table.get(fold_all(t))
            if w and w != t and t not in words:
                out.append({'code': self._mark(t, w), 'found': t, 'fix': w})
                fixed.append(w)
            else:
                fixed.append(t)
        if self._hit(p, ' '.join(fixed), False):
            return out
        return [{'code': self._mark(t, table[fold_all(t)]), 'found': t, 'fix': table[fold_all(t)]} for t in text.split(' ')
                if table.get(fold_all(t)) and table[fold_all(t)] != t]

    def _article(self, art, gender, number):
        for a, (g, n) in self.d['articles'].items():
            if (a in DEFINITE) == (art in DEFINITE) and g == gender and n == number:
                return a
        return None

    def _agreement(self, text):
        t, errs, last, at = text.split(' '), [], None, -9
        for i, word in enumerate(t):
            noun = self.nouns.get(fold_all(word))
            if noun:
                last, at = noun, i
                art = self.d['articles'].get(t[i - 1]) if i else None
                if art:
                    new = noun['o'] if art[1] != noun['n'] and noun.get('o') else word
                    want = self._article(t[i - 1], 'm' if new in self.d['stressedA'] else noun['g'], art[1])
                    if want and (want != t[i - 1] or new != word):
                        errs.append({'code': 'agreement_number' if new != word else 'agreement_gender', 'found': f'{t[i - 1]} {word}', 'fix': f'{want} {new}'})
                        t[i - 1], t[i] = want, new
                    if art[1] != noun['n']:
                        last = self.d['nouns'].get(new) or noun
                continue
            row = next((r for r in self.d['adjectives'] if any(fold_all(f) == fold_all(word) for f in r)), None)
            if row and last and i - at <= 4:
                want = row[(2 if last['n'] == 'p' else 0) + (1 if last['g'] == 'f' else 0)]
                if fold_all(want) != fold_all(word):
                    errs.append({'code': 'agreement_gender', 'found': word, 'fix': want})
                    t[i] = want
        for i, word in enumerate(t):
            m = re.fullmatch(r'(gusta|encanta)(n?)', word)
            nxt = next((w for w in t[i + 1:] if w in self.d['articles']), None) if m else None
            if not nxt or any(re.search(r'[aei]r(se)?$', w) for w in t[i + 1:t.index(nxt, i + 1)]):
                continue
            want = m.group(1) + ('n' if self.d['articles'][nxt][1] == 'p' else '')
            if want != word:
                errs.append({'code': 'gustar_number', 'found': word, 'fix': want})
                t[i] = want
        return ' '.join(t), errs

    def _verb_repair(self, item, text):
        t = text.split(' ')
        for same in (True, False):
            for i, word in enumerate(t):
                for use in self.forms.get(word, ()):
                    for tense, forms in self.verbs[use['verb']].items():
                        if not isinstance(forms, list) or (tense == use['tense']) != same:
                            continue
                        for form in forms:
                            if form == word:
                                continue
                            hit = self._accepts(item, ' '.join(t[:i] + [form] + t[i + 1:]))
                            if hit:
                                return hit, {'code': 'verb_person' if same else 'verb_tense', 'found': word, 'fix': form}
        return None

    def _region(self, text, locale):
        t = text.split(' ')
        for r in self.d['region']:
            if not r.get(locale):
                continue
            for loc, words in r.items():
                if loc in ('concept', locale) or not isinstance(words, list):
                    continue
                found = next((w for w in words if w in t and w not in r[locale]), None)
                if found:
                    return {'concept': r['concept'], 'found': found, 'suggest': r[locale][min(words.index(found), len(r[locale]) - 1)]}
        return None

    @staticmethod
    def _result(verdict, **extra):
        good = verdict in ('accept', 'accept_with_region_note')
        return {'verdict': verdict, 'intent': 'done' if good else 'unknown', 'form': 'ok' if good else 'unknown', 'tag': '', 'errors': [],
                'region': None, 'retry': not good, 'record': False, **extra}

    def _wrong(self, errors, intent, **extra):
        return self._result(self.d['errors'][errors[0]['code']]['verdict'], **{'intent': intent, 'form': 'issue', 'errors': errors, 'retry': True, 'record': True, **extra})

    def _spelling(self, item, raw):
        clean = (lambda s: nfc(s).strip()) if item.get('caseSensitive') else normalize
        text, answers = clean(raw), [clean(a) for a in item['answers']]
        if text in answers:
            return self._result('accept')
        near = next((a for a in answers if fold_all(a) == fold_all(text)), None)
        code = self._mark(text, near) if near else 'spelling_other'
        return self._wrong([{'code': code, 'found': text, 'fix': near or answers[0]}], 'missed')

    def _conjugation(self, item, raw):
        words = normalize(raw).split(' ')
        if len(words) > 1 and any(fold_all(p) == fold_all(words[0]) for p in PRONOUNS):
            words = words[1:]
        text, target = ' '.join(words), self.verbs[item['verb']][item['tense']][item['person']]
        if text == target:
            return self._result('accept')
        uses = [u for u in self.forms.get(text, ()) if u['verb'] == item['verb']]
        if any(u['tense'] == item['tense'] for u in uses):
            code = 'verb_person'
        elif uses:
            code = 'verb_tense'
        else:
            code = self._mark(text, target) if fold_all(text) == fold_all(target) else 'verb_unknown'
        return self._wrong([{'code': code, 'found': text, 'fix': target}], 'missed')

    def _open(self, item, raw, locale, channel):
        text = normalize(raw)

        def finish(hit, body, errors):
            accents = self._accents(hit['p'], body) if hit['fold'] and channel != 'speech' else []
            region, found = self._region(text, locale), errors + accents
            if found:
                return self._wrong(found, 'done', tag=hit['tag'], region=region)
            return self._result('accept_with_region_note' if region else 'accept', tag=hit['tag'], region=region)

        direct = self._accepts(item, text)
        rule = next((e for e in item.get('errors') or [] if self._hit(e['p'], text, True)), None)
        if direct and not (item.get('errorsFirst') and rule):
            return finish(direct, text, [])
        if rule:
            return self._wrong([{'code': rule['code'], 'found': text, 'fix': rule['fix']}], rule.get('intent') or 'done', region=self._region(text, locale))
        if item.get('register') == 'usted':
            words = text.split(' ')
            found = [w for w in words if w in self.d['tuteo']]
            if found:
                hit = self._accepts(item, ' '.join(self.d['tuteo'].get(w, w) for w in words))
                return self._wrong([{'code': 'formality', 'found': ', '.join(found), 'fix': ', '.join(f"{w} → {self.d['tuteo'][w]}" for w in found) if hit else item['model']}], 'done' if hit else 'missed')
        fixed, errs = self._agreement(text)
        if errs:
            hit = self._accepts(item, fixed)
            if hit:
                return finish(hit, fixed, errs)
        for body, before in ((text, []), (fixed, errs)):
            found = self._verb_repair(item, body)
            if found:
                return finish(found[0], body, before + [found[1]])
        return self._result('unsure')

    def grade(self, item, answer, locale='es-MX', channel='text', confidence=None):
        item = self.items[item] if isinstance(item, str) else item
        mode = item['mode']
        if mode == 'choice':
            i = int(answer)
            if i == item['correct']:
                return self._result('accept')
            return self._wrong([{'code': 'wrong_choice', 'found': item['choices'][i] if 0 <= i < len(item['choices']) else '', 'fix': item['choices'][item['correct']]}], 'missed')
        if mode == 'phoneme':
            return self._result('insufficient_audio')
        if not normalize(answer):
            return self._result('empty')
        if channel == 'speech' and confidence is not None and confidence < self.d['minConfidence']:
            return self._result('low_confidence')
        if mode == 'sense':
            return self._result('need_context' if fold_all(normalize(answer)) in [fold_all(s) for s in item['senses']] else 'unsure')
        if mode == 'spelling':
            return self._spelling(item, answer)
        if mode == 'conjugation':
            return self._conjugation(item, answer)
        return self._open(item, answer, locale, channel)

    def feedback(self, res, lang, region_name=''):
        texts, out = self.d['texts'], []
        if res['errors']:
            e = res['errors'][0]
            spec = self.d['errors'][e['code']]
            if res['intent'] == 'done':
                out.append(es_content.text(texts['accept_intent'], lang))
            out.append(es_content.text(spec['message'], lang))
            tpl = es_content.text(texts['write_as' if spec['skill'] == 'spelling' else 'fix'], lang)
            out.append(tpl.replace('{found}', e['found']).replace('{fix}', e['fix']))
        else:
            out.append(es_content.text(texts.get(res['verdict']) or texts['accept'], lang))
        if res['region']:
            r = res['region']
            out.append(es_content.text(texts['region'], lang).replace('{found}', r['found']).replace('{suggest}', r['suggest']).replace('{region}', region_name))
        return out


_DEFAULT = None


def default():
    global _DEFAULT
    if _DEFAULT is None:
        _DEFAULT = Grader()
    return _DEFAULT
