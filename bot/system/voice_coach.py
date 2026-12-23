from system import i18n
from system.i18n import tr


def _s(value):
    if value is None:
        return ''
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, dict):
        for key in ('instruction_vi', 'explanation_vi', 'text', 'title', 'prompt_1'):
            if value.get(key):
                return _s(value[key])
        return ''
    if isinstance(value, list):
        return ' '.join(x for x in (_s(v) for v in value) if x)
    return str(value).strip()


def _mode(student):
    try:
        from system import language
        return language.mode(student)
    except Exception:
        return 'support'


def roleplay_guidance(scenario, student):
    m = _mode(student)
    key = m if m in ('immersion', 'balanced') else 'support'
    return tr(f'bot.voice_coach.roleplay.{key}', _lang=i18n.support(), scenario=scenario)
