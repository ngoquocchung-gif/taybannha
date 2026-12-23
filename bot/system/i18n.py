import json
import os
from contextvars import ContextVar
from pathlib import Path

from system import product

ROOT = Path(__file__).resolve().parent.parent / 'i18n'
_REG = None
_CAT = {}
STATE = {'ui': '', 'support': '', 'native': '', 'targetLocale': '', 'mode': '', 'level': ''}
SNAPSHOT = ContextVar('language_snapshot', default=None)
TARGET = 'es'
FALLBACK_REGISTRY = {
    'default': 'en', 'target': TARGET, 'defaultTargetLocale': 'es-MX',
    'targetLocales': {'es-MX': {'native': 'Español (México)', 'english': 'Spanish (Mexico)', 'voices': ['es-MX', 'es-US', 'es-419'], 'pluralYou': 'ustedes', 'accent': 'Mexican Spanish accent'},
                      'es-ES': {'native': 'Español (España)', 'english': 'Spanish (Spain)', 'voices': ['es-ES'], 'pluralYou': 'vosotros', 'accent': 'Castilian Spanish accent from Spain'}},
    'modes': ['support', 'balanced', 'immersion'], 'levels': ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
    'uiReleased': ['en'], 'supportReleased': ['en', 'es'],
    'locales': [{'code': 'en', 'native': 'English', 'english': 'English', 'dir': 'ltr', 'status': 'full', 'fallback': [], 'voice': 'en-US'},
                {'code': 'es', 'native': 'Español', 'english': 'Spanish', 'dir': 'ltr', 'status': 'full', 'fallback': ['en'], 'voice': 'es-MX'}],
}

LEGACY_ENUMS = {
    'correction': {'Nhẹ nhàng': 'gentle', 'Giáo viên': 'teacher', 'Sửa kỹ': 'strict', 'Không sửa khi nói': 'conversation'},
    'goal': {'Giao tiếp': 'conversation', 'Giao tiếp tiếng Anh': 'conversation', 'Công việc': 'business', 'Du lịch': 'travel',
             'Tự tin nói chuyện': 'fluency', 'Học toàn diện': 'general'},
}


def registry():
    global _REG
    if _REG is None:
        try:
            _REG = json.loads((ROOT / 'registry.json').read_text(encoding='utf-8'))
        except Exception:
            _REG = FALLBACK_REGISTRY
    return _REG


def locales():
    return list(registry().get('locales') or [])


def info(code):
    for loc in locales():
        if loc.get('code') == code:
            return loc
    return None


def match(tag):
    tag = str(tag or '').replace('_', '-').strip()
    if not tag:
        return None
    low = tag.lower()
    for loc in locales():
        if loc['code'].lower() == low or low in [a.lower() for a in loc.get('aliases') or []]:
            return loc['code']
    parts = low.split('-')
    if parts[0] == 'zh':
        return 'zh-Hant' if ('hant' in parts or set(parts) & {'tw', 'hk', 'mo'}) else 'zh-Hans'
    for n in range(len(parts) - 1, 0, -1):
        sub = '-'.join(parts[:n])
        for loc in locales():
            if loc['code'].lower() == sub or sub in [a.lower() for a in loc.get('aliases') or []]:
                return loc['code']
    return None


def chain(code):
    out = []
    for c in [code] + list((info(code) or {}).get('fallback') or []) + [registry().get('default') or 'en']:
        if c and info(c) and c not in out:
            out.append(c)
    return out


def accent(locale):
    return ((registry().get('targetLocales') or {}).get(locale) or {}).get('accent') or ''


def target_locale(tag):
    low = str(tag or '').replace('_', '-').strip().lower()
    table = registry().get('targetLocales') or {}
    for code in table:
        if code.lower() == low:
            return code
    return registry().get('defaultTargetLocale') or 'es-MX'


def _auto(v):
    return str(v or '').strip().lower() in ('', 'auto')


def resolve(spec=None, released=None):
    spec = spec or {}
    reg = registry()
    released = released or {'ui': reg.get('uiReleased') or [], 'support': reg.get('supportReleased') or []}
    default = reg.get('default') or 'en'
    wanted_ui = None if _auto(spec.get('ui')) else match(spec.get('ui'))
    if wanted_ui in released['ui']:
        ui_code = wanted_ui
    elif wanted_ui:
        ui_code = default
    else:
        seen = [match(x) for x in spec.get('device') or []]
        ui_code = next((c for c in seen if c in released['ui']), default)
    wanted_support = None if _auto(spec.get('support')) else match(spec.get('support'))
    support_code = wanted_support if wanted_support in released['support'] else (ui_code if ui_code in released['support'] else default)
    level = str(spec.get('level') or '').strip().upper()
    level = level if level in reg['levels'] else 'A1'
    chosen = str(spec.get('mode') or '').strip().lower()
    chosen = chosen if chosen in reg['modes'] else ('support' if level in ('A1', 'A2') else 'balanced' if level in ('B1', 'B2') else 'immersion')
    return {'ui': ui_code, 'support': support_code, 'native': None if _auto(spec.get('native')) else match(spec.get('native')),
            'target': reg.get('target') or TARGET, 'targetLocale': target_locale(spec.get('targetLocale')), 'mode': chosen, 'level': level,
            'supportIsTarget': support_code == (reg.get('target') or TARGET), 'dir': (info(ui_code) or {}).get('dir') or 'ltr',
            'requestedUi': wanted_ui, 'requestedSupport': wanted_support}


def current(**extra):
    return resolve({**STATE, **(SNAPSHOT.get() or {}), **{k: v for k, v in extra.items() if v}})


def set_locale(ui=None, support=None, native=None, target_locale=None):
    if ui is not None:
        STATE['ui'] = ui or ''
        if support is None:
            STATE['support'] = ''
    if support is not None:
        STATE['support'] = support or ''
    if native is not None:
        STATE['native'] = native or ''
    if target_locale is not None:
        STATE['targetLocale'] = target_locale or ''
    ctx = current()
    return {k: ctx[k] for k in ('ui', 'support', 'native', 'targetLocale')}


def parse_snapshot(raw):
    try:
        data = json.loads(raw or '')
    except (TypeError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    return {k: str(data[k])[:20] for k in ('ui', 'support', 'native', 'targetLocale') if isinstance(data.get(k), str)}


def ui():
    return current()['ui']


def support():
    return current()['support']


def native():
    return current()['native']


def locale():
    return current()['targetLocale']


def _catalog(code, ns):
    k = (code, ns)
    if k not in _CAT:
        try:
            _CAT[k] = json.loads((ROOT / code / f'{ns}.json').read_text(encoding='utf-8'))
        except Exception:
            _CAT[k] = {}
    return _CAT[k]


def plural_category(n, code):
    try:
        n = abs(int(n))
    except (TypeError, ValueError):
        n = 0
    base = (code or 'en').split('-')[0]
    if base in {'ja', 'ko', 'zh', 'th', 'id', 'vi', 'ms'}:
        return 'other'
    if base in {'fr', 'hi', 'bn', 'fa'} or code == 'pt-BR':
        return 'one' if n in (0, 1) else 'other'
    if base in {'ru', 'uk', 'sr', 'hr'}:
        if n % 10 == 1 and n % 100 != 11:
            return 'one'
        if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
            return 'few'
        return 'many' if base in {'ru', 'uk'} else 'other'
    if base == 'pl':
        if n == 1:
            return 'one'
        if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
            return 'few'
        return 'many'
    if base in {'cs', 'sk'}:
        return 'one' if n == 1 else ('few' if 2 <= n <= 4 else 'other')
    if base == 'ro':
        return 'one' if n == 1 else ('few' if n == 0 or 2 <= n % 100 <= 19 else 'other')
    if base == 'ar':
        if n in (0, 1, 2):
            return ('zero', 'one', 'two')[n]
        if 3 <= n % 100 <= 10:
            return 'few'
        return 'many' if 11 <= n % 100 <= 99 else 'other'
    if base == 'he':
        return 'one' if n == 1 else ('two' if n == 2 else 'other')
    return 'one' if n == 1 else 'other'


class _Vars(dict):
    def __missing__(self, key):
        if key == 'support_lang':
            return name_of(support(), 'native')
        if key == 'app':
            return product.NAME
        return '{' + key + '}'


def tr(key, _lang=None, _ns='bot', **vars):
    code = _lang or ui()
    for c in chain(code):
        cat = _catalog(c, _ns)
        if key in cat:
            v = cat[key]
            if isinstance(v, dict):
                n = vars.get('n', vars.get('count', 0))
                v = v.get(plural_category(n, c)) or v.get('other') or next(iter(v.values()), '')
            try:
                return str(v).format_map(_Vars(vars))
            except (ValueError, IndexError):
                return str(v)
    return key


def has(key, _ns='bot'):
    return any(key in _catalog(c, _ns) for c in chain(ui()))


def name_of(code, in_lang='en'):
    loc = info(code) or {}
    return loc.get('english' if in_lang == 'en' else 'native') or code


def enum_key(kind, stored):
    table = LEGACY_ENUMS.get(kind) or {}
    if stored in table:
        return table[stored]
    return stored if stored in table.values() else None


def stored_enum(kind, key):
    for stored, k in (LEGACY_ENUMS.get(kind) or {}).items():
        if k == key:
            return stored
    return key


def enum_label(kind, stored):
    k = enum_key(kind, stored)
    return tr(f'bot.enum.{kind}.{k}') if k and has(f'bot.enum.{kind}.{k}') else (stored or '')


class LazyText:
    __slots__ = ('key', 'vars')

    def __init__(self, key, vars=None):
        self.key = key
        self.vars = vars or {}

    def __str__(self):
        return tr(self.key, **self.vars)

    def __repr__(self):
        return repr(str(self))

    def __format__(self, spec):
        return format(str(self), spec)

    def __add__(self, other):
        return str(self) + str(other)

    def __radd__(self, other):
        return str(other) + str(self)

    def __mod__(self, other):
        return str(self) % other

    def __eq__(self, other):
        return str(self) == str(other)

    def __lt__(self, other):
        return str(self) < str(other)

    def __hash__(self):
        return hash(self.key)

    def __len__(self):
        return len(str(self))

    def __contains__(self, item):
        return item in str(self)

    def __iter__(self):
        return iter(str(self))

    def __getitem__(self, i):
        return str(self)[i]

    def __bool__(self):
        return True

    def __getattr__(self, name):
        return getattr(str(self), name)


def ltr(key, **vars):
    return LazyText(key, vars)


def pack(v):
    if isinstance(v, LazyText):
        return [v.key, {k: (pack(x) if isinstance(x, LazyText) else x) for k, x in v.vars.items()}]
    return None


def unpack(p, default=''):
    if not (isinstance(p, list) and len(p) == 2 and isinstance(p[0], str) and isinstance(p[1], dict)):
        return default
    return tr(p[0], **{k: (unpack(x, x) if isinstance(x, list) else x) for k, x in p[1].items()})


def packed(**fields):
    return {k: pack(v) for k, v in fields.items() if isinstance(v, LazyText)}
