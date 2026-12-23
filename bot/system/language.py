import json

from system import i18n
from system.i18n import tr, ltr

TARGET = i18n.TARGET
SUPPORT_SHARE = {'A1': 85, 'A2': 65, 'B1': 40, 'B2': 20, 'C1': 5, 'C2': 0}
L1_ROOT = i18n.ROOT / 'l1'
_L1 = {}

MODES = {
    'support': {
        'label': ltr('bot.language.mode.support'),
        'description': ltr('bot.language.mode.support_desc'),
        'explanation': 'support-language-first',
    },
    'balanced': {
        'label': ltr('bot.language.mode.balanced'),
        'description': ltr('bot.language.mode.balanced_desc'),
        'explanation': 'bilingual-short',
    },
    'immersion': {
        'label': ltr('bot.language.mode.immersion'),
        'description': ltr('bot.language.mode.immersion_desc'),
        'explanation': 'target-first',
    },
}


def mode(student):
    selected = ((student or {}).get('language_support') or '').strip().lower()
    if selected in MODES:
        return selected

    level = ((student or {}).get('level') or 'A1').upper()
    return 'support' if level in {'A1', 'A2'} else ('balanced' if level in {'B1', 'B2'} else 'immersion')


def label(student):
    return MODES[mode(student)]['label']


def settings_text(student):
    m = mode(student)
    return tr('bot.language.settings_text', label=MODES[m]['label'], description=MODES[m]['description'])


def _load_l1(code):
    if code not in _L1:
        try:
            _L1[code] = json.loads((L1_ROOT / f'{code}.json').read_text(encoding='utf-8'))
        except Exception:
            _L1[code] = None
    return _L1[code]


def l1_profile(code):
    prof = _load_l1(code) if code else None
    if prof:
        return dict(prof, generic=False)
    return {'code': code, 'language_en': i18n.name_of(code, 'en') if code else '', 'generic': True, 'register': '', 'persona': '', 'grammar': [],
            'pronunciation': [], 'vocabulary': [], 'teaching': [], 'causes': {}, 'level_examples': {}}


def language_context(student=None):
    student = student or {}
    base = i18n.current(level=student.get('level'), mode=student.get('language_support'))
    sup, ui, native = base['support'], base['ui'], base['native']
    loc = i18n.info(sup) or {}
    region = (i18n.registry().get('targetLocales') or {}).get(base['targetLocale']) or {}
    return {
        'ui': ui,
        'ui_name_en': i18n.name_of(ui, 'en'),
        'support': sup,
        'support_name_en': i18n.name_of(sup, 'en'),
        'support_native': i18n.name_of(sup, 'native'),
        'support_dir': loc.get('dir') or 'ltr',
        'support_voice': loc.get('voice') or '',
        'support_is_target': sup == TARGET,
        'native': native,
        'native_name_en': i18n.name_of(native, 'en') if native else '',
        'target': TARGET,
        'target_locale': base['targetLocale'],
        'target_locale_en': region.get('english') or base['targetLocale'],
        'target_voices': list(region.get('voices') or [base['targetLocale']]),
        'plural_you': region.get('pluralYou') or 'ustedes',
        'mode': base['mode'],
        'level': base['level'],
        'l1_profile': l1_profile(native),
    }


def support_name(ctx=None):
    return (ctx or language_context())['support_name_en']


def support_is_target(ctx=None):
    return (ctx or language_context())['support'] == TARGET


def l1_name(ctx=None):
    ctx = ctx or language_context()
    return ctx['native_name_en'] if ctx['native'] and ctx['native'] != TARGET else ''


def l1_style(ctx=None):
    name = l1_name(ctx)
    return f'the {name}-style sentence' if name else 'the literal-translation sentence'


def cause(key, ctx=None):
    causes = (ctx or language_context())['l1_profile'].get('causes') or {}
    return causes.get(key, '')


def share(level):
    return SUPPORT_SHARE.get(str(level or '').upper(), 0)


def learner_phrase(ctx=None):
    ctx = ctx or language_context()
    if support_is_target(ctx):
        return 'a learner who wants explanations in simple Spanish'
    return f"a learner who reads explanations in {ctx['support_name_en']}"


def mode_line(student=None, ctx=None):
    ctx = ctx or language_context(student)
    s = ctx['support_name_en']
    if support_is_target(ctx):
        return {
            'support': 'very simple, slow, graded Spanish for explanations; clear Spanish examples and practice',
            'balanced': 'short, simple Spanish explanations next to natural Spanish practice',
            'immersion': 'natural Spanish at the learner\'s level for everything',
        }[ctx['mode']]
    return {
        'support': f'{s} support for explanations; Spanish for examples and practice',
        'balanced': f'Spanish first, short {s} clarifications when they help',
        'immersion': f'Spanish almost all the time; {s} only if the learner is stuck or asks',
    }[ctx['mode']]


def l1_notes(ctx=None, areas=('grammar', 'pronunciation', 'vocabulary'), limit=3):
    ctx = ctx or language_context()
    prof = ctx['l1_profile']
    out = []
    for area in areas:
        for item in (prof.get(area) or [])[:limit]:
            out.append(f'  * {area}: {item}')
    return out


def region_line(ctx=None):
    ctx = ctx or language_context()
    return (f"- Spanish variety: {ctx['target_locale_en']} ({ctx['target_locale']}). Use it for examples, dialogue and model answers, with "
            f"{ctx['plural_you']} for informal plural 'you'. Accept natural wording from other regions and mention the difference briefly; "
            'never mark a valid regional choice as an error.')


def prompt_block(student=None, ctx=None, areas=('grammar', 'pronunciation', 'vocabulary'), limit=3):
    ctx = ctx or language_context(student)
    prof = ctx['l1_profile']
    s = ctx['support_name_en']
    lines = ['LANGUAGES (target language and explanation language)',
             '- Target language: Spanish. Every Spanish example, dialogue line, practice item, question, model answer and '
             'corrected sentence stays in natural Spanish; never replace them with translations.',
             region_line(ctx)]
    if support_is_target(ctx):
        lines.append('- Explanation language: Spanish. Write explanations, instructions, hints and feedback in simple Spanish adapted '
                     'to the learner\'s level (short sentences, common words, examples instead of grammar terms). Do not use any other language.')
        lines.append('- JSON fields whose names end in "_vi" are historical names: write their content in simple Spanish.')
    else:
        lines.append(f"- Explanation language: {s} ({ctx['support_native']}). Write every explanation, instruction, hint, meaning, "
                     f'translation and piece of feedback for the learner directly in natural {s}, as a native-speaking teacher '
                     'would - never translate it from another language.')
        lines.append(f'- JSON fields whose names end in "_vi" are historical names: write their content in {s}.')
    if prof.get('register') and prof.get('code') == ctx['support']:
        lines.append(f"- Tone in {s}: {prof['register']}")
    if ctx['ui'] != ctx['support']:
        lines.append(f"- The app interface is in {ctx['ui_name_en']}; that is only for buttons and menus. Explanations stay in {s}.")
    lines.append(f"- Support mode: {mode_line(student, ctx)}.")
    notes = l1_notes(ctx, areas, limit)
    if notes:
        lines.append(f"- Typical difficulties of {ctx['native_name_en']} speakers learning Spanish. They are tendencies, not facts about this learner: "
                     'use them only when the content touches them or the learner actually shows them:')
        lines += notes
    else:
        lines.append('- The learner\'s first language is unknown. Diagnose only from what the learner actually says or writes.')
    for item in (prof.get('teaching') or [])[:2]:
        lines.append(f'- Teaching tip: {item}')
    lines.append('- You may use everyday situations familiar to the learner, but never stereotypes about countries or cultures.')
    return '\n'.join(lines)


def bank_key(key, ctx=None):
    ctx = ctx or language_context()
    return f"{key}@{ctx['support']}@{ctx['target_locale']}"


def goal_en(student):
    raw = str((student or {}).get('goal') or '').strip()
    key = i18n.enum_key('goal', raw)
    return {'conversation': 'everyday communication', 'business': 'Spanish for work', 'travel': 'travel',
            'fluency': 'speaking with confidence', 'general': 'all-round Spanish'}.get(key, raw or 'all-round Spanish')


def correction_en(student):
    raw = str((student or {}).get('correction_mode') or '').strip()
    key = i18n.enum_key('correction', raw)
    return {'gentle': 'gentle', 'teacher': 'balanced teacher', 'strict': 'thorough', 'conversation': 'do not interrupt while speaking'}.get(key, raw or 'gentle')


def lesson_prompt(student):
    ctx = language_context(student)
    s = ctx['support_name_en']
    m = ctx['mode']
    if support_is_target(ctx):
        if m == 'immersion':
            return 'Use natural Spanish at the learner\'s level for explanations, instructions, examples and practice.'
        return ('Use very simple, graded Spanish for explanations and instructions, with clear Spanish examples. Keep active exercises '
                'and speaking prompts in Spanish. Do not use any other language.')
    if m == 'support':
        return (f'Use {s} for explanations and instructions, with clear Spanish examples. Keep active exercises and speaking prompts '
                'in Spanish. Do not translate every Spanish sentence.')
    if m == 'balanced':
        return (f'Use short {s} explanations alongside important Spanish terms/examples. Keep exercises, dialogue, speaking prompts '
                f'and quiz questions primarily in Spanish. Use {s} only where it improves understanding.')
    return (f'Use Spanish for explanations, instructions, examples and practice at the learner\'s level. Avoid automatic {s} translation. '
            f'If a concept is likely to block understanding, give one brief {s} clarification, then return to Spanish.')


def feedback_prompt(student):
    ctx = language_context(student)
    s = ctx['support_name_en']
    m = ctx['mode']
    if support_is_target(ctx):
        return ('Feedback language: explain mistakes briefly in simple Spanish adapted to the learner\'s level, keep corrected/natural '
                'Spanish sentences in Spanish, then ask the learner to try again in Spanish.')
    if m == 'support':
        return (f'Feedback language: explain mistakes briefly in {s}, keep corrected/natural Spanish sentences in Spanish, then ask the '
                'learner to try again in Spanish.')
    if m == 'balanced':
        return (f'Feedback language: keep the main feedback concise; explanations may be in {s} when useful, but correction and retry '
                'prompts must remain in Spanish.')
    return (f'Feedback language: give feedback primarily in Spanish at the learner\'s level. Use {s} only for a short clarification when '
            'the learner would otherwise misunderstand. Always keep corrected Spanish examples in Spanish.')


def roleplay_prompt(student):
    ctx = language_context(student)
    s = ctx['support_name_en']
    m = ctx['mode']
    if support_is_target(ctx):
        return 'Roleplay should be in Spanish. Give a short, simpler Spanish hint when the learner gets stuck or asks for help.'
    if m == 'support':
        return f'Roleplay should be mostly Spanish. Give a short {s} hint only when the learner gets stuck or explicitly asks for help.'
    if m == 'balanced':
        return f'Roleplay should be Spanish-first. Give brief {s} hints only when needed; do not translate every turn.'
    return f'Roleplay should be immersive Spanish. Do not translate turns automatically. Give {s} help only after the learner is clearly stuck or asks for it.'


def quiz_prompt(student):
    ctx = language_context(student)
    s = ctx['support_name_en']
    m = ctx['mode']
    if support_is_target(ctx):
        return 'Question, options and explanation should be Spanish; keep the explanation simple enough for the learner level.'
    if m == 'support':
        return f'Question and options should be Spanish; after the answer, explain why in simple {s} plus the key Spanish phrase.'
    if m == 'balanced':
        return f'Question and options should be Spanish; the explanation is short, in {s}, quoting the key Spanish words.'
    return f'Question, options and explanation should be Spanish at the learner level; add {s} only if the learner is clearly confused.'


def vocab_prompt(student):
    ctx = language_context(student)
    s = ctx['support_name_en']
    m = ctx['mode']
    if support_is_target(ctx):
        return 'Show the Spanish word, a short simple Spanish definition, a pronunciation hint (IPA), an Spanish example and an Spanish mini-quiz.'
    if m == 'support':
        return f'Show the Spanish word, a concise {s} meaning, a pronunciation hint (IPA), an Spanish example and an Spanish mini-quiz.'
    if m == 'balanced':
        return f'Prioritize Spanish meaning/context, with a short {s} meaning only when useful. Example and mini-quiz stay in Spanish.'
    return f'Teach the word through Spanish context. Avoid automatic {s} translation; use a brief {s} gloss only when necessary.'
