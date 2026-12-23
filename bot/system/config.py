import os
import logging
from pathlib import Path
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / '.env')

DATA_DIR = ROOT / 'vozneli_data'
TEMP_DIR = ROOT / 'temp'
LOG_DIR = ROOT / 'logs'
for p in (DATA_DIR, TEMP_DIR, LOG_DIR):
    p.mkdir(parents=True, exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
)
logger = logging.getLogger('EnglishBot')

LOCAL_USER_ID = 1000001
LOCAL_USER_NAME = 'Bạn'


def user_allowed(user_id) -> bool:
    return True


def split_env(prefix):
    indexed = []
    for key, value in os.environ.items():
        suffix = key[len(prefix):] if key.startswith(prefix) else ''
        if suffix.isdigit() and value.strip():
            indexed.append((int(suffix), value.strip()))
    return [value for _, value in sorted(indexed)]


def indexed_env(prefix):
    out = {}
    for key, value in os.environ.items():
        suffix = key[len(prefix):] if key.startswith(prefix) else ''
        if suffix.isdigit() and value.strip():
            out[int(suffix)] = value.strip()
    return out


GEMINI_KEYS = split_env('GEMINI_KEY_')
legacy_gemini = os.getenv('GEMINI_API_KEY', '').strip()
if legacy_gemini and legacy_gemini not in GEMINI_KEYS:
    GEMINI_KEYS.append(legacy_gemini)

GROQ_KEYS = split_env('GROQ_API_KEY_')
legacy_groq = os.getenv('GROQ_API_KEY', '').strip()
if legacy_groq and legacy_groq not in GROQ_KEYS:
    GROQ_KEYS.append(legacy_groq)

GROQ_MODEL = os.getenv('GROQ_MODEL', 'openai/gpt-oss-120b').strip()

GEMINI_TRANSCRIBE_LIVE_MODEL = os.getenv('GEMINI_TRANSCRIBE_LIVE_MODEL', 'gemini-3.5-transcribe-live').strip()
GEMINI_TRANSCRIBE_MODEL = os.getenv('GEMINI_TRANSCRIBE_MODEL', 'gemini-3.5-transcribe').strip()
GEMINI_TRANSLATION_MODEL = os.getenv('GEMINI_TRANSLATION_MODEL', 'gemini-3.5-flash-lite').strip()
LIVE_TRANSLATION_ENABLED = os.getenv('LIVE_TRANSLATION_ENABLED', 'true').strip().lower() in {'1', 'true', 'yes', 'on'}
LIVE_TRANSLATION_SAVE_HISTORY = os.getenv('LIVE_TRANSLATION_SAVE_HISTORY', 'true').strip().lower() in {'1', 'true', 'yes', 'on'}
LIVE_TRANSLATION_POSTCHECK = os.getenv('LIVE_TRANSLATION_POSTCHECK', 'false').strip().lower() in {'1', 'true', 'yes', 'on'}


def _tr_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name, '').strip().lower()
    return default if not raw else raw in {'1', 'true', 'yes', 'on'}


def _tr_int(name: str, default: int, low: int, high: int) -> int:
    try:
        value = int(float(os.getenv(name, '').strip() or default))
    except (TypeError, ValueError):
        value = default
    return max(low, min(high, value))


LIVE_TRANSLATION_SOURCE_LANGS = [x.strip() for x in os.getenv('LIVE_TRANSLATION_SOURCE_LANGS', '').split(',') if x.strip()][:4]
LIVE_TRANSCRIBE_MODE = os.getenv('LIVE_TRANSCRIBE_MODE', 'SMART').strip().upper()
if LIVE_TRANSCRIBE_MODE not in {'SMART', 'VERBATIM'}:
    LIVE_TRANSCRIBE_MODE = ''
LIVE_TRANSLATION_CUSTOM_VOCABULARY = [x.strip()[:60] for x in os.getenv('LIVE_TRANSLATION_CUSTOM_VOCABULARY', '').split(',') if x.strip()][:100]
GEMINI_TRANSLATION_THINKING_LEVEL = os.getenv('GEMINI_TRANSLATION_THINKING_LEVEL', '').strip().lower()
if GEMINI_TRANSLATION_THINKING_LEVEL not in {'', 'minimal', 'low', 'medium', 'high'}:
    GEMINI_TRANSLATION_THINKING_LEVEL = ''
LIVE_TRANSLATION_TUNING = {
    'drafts': _tr_bool('LIVE_TRANSLATION_DRAFTS', True),
    'draftDebounceMs': _tr_int('LIVE_TRANSLATION_DRAFT_DEBOUNCE_MS', 450, 150, 3000),
    'draftMaxPerSegment': _tr_int('LIVE_TRANSLATION_DRAFT_MAX_PER_SEGMENT', 4, 1, 8),
    'draftMinWords': _tr_int('LIVE_TRANSLATION_DRAFT_MIN_WORDS', 6, 2, 30),
    'rpm': _tr_int('LIVE_TRANSLATION_RPM', 30, 4, 2000),
    'burst': _tr_int('LIVE_TRANSLATION_BURST', 4, 1, 20),
    'maxConcurrency': _tr_int('LIVE_TRANSLATION_MAX_CONCURRENCY', 2, 1, 4),
    'timeoutMs': _tr_int('LIVE_TRANSLATION_TIMEOUT_MS', 8000, 2000, 30000),
    'contextSegments': _tr_int('LIVE_TRANSLATION_CONTEXT_SEGMENTS', 2, 0, 4),
    'clientVad': _tr_bool('LIVE_TRANSLATION_CLIENT_VAD', True),
    'silenceGate': _tr_bool('LIVE_TRANSLATION_SILENCE_GATE', True),
    'rotateMs': _tr_int('LIVE_TRANSCRIBE_ROTATE_SEC', 540, 60, 590) * 1000,
    'thinkingLevel': GEMINI_TRANSLATION_THINKING_LEVEL,
    'direction': (os.getenv('LIVE_TRANSLATION_DIRECTION', 'auto').strip().lower() if os.getenv('LIVE_TRANSLATION_DIRECTION', 'auto').strip().lower() in {'auto', 'en-vi', 'vi-en'} else 'auto'),
}

LIVE_TRANSLATE_SUPPORTED_LANGUAGES = (
    'af', 'ak', 'sq', 'am', 'ar', 'hy', 'az', 'eu', 'be', 'bn', 'bg', 'my', 'ca', 'zh-Hans', 'zh-Hant', 'hr', 'cs', 'da',
    'nl', 'en', 'et', 'fil', 'fi', 'fr', 'gl', 'ka', 'de', 'el', 'gu', 'ha', 'he', 'hi', 'hu', 'is', 'id', 'it', 'ja',
    'jv', 'kn', 'kk', 'km', 'rw', 'ko', 'lo', 'lv', 'lt', 'mk', 'ms', 'ml', 'mr', 'mn', 'ne', 'no', 'fa', 'pl', 'pt-BR',
    'pt-PT', 'pa', 'ro', 'ru', 'sr', 'sd', 'si', 'sk', 'sl', 'es', 'su', 'sw', 'sv', 'ta', 'te', 'th', 'tr', 'uk', 'ur',
    'uz', 'vi', 'zu',
)
_LIVE_TRANSLATE_CODES = {code.lower(): code for code in LIVE_TRANSLATE_SUPPORTED_LANGUAGES}


def _live_lang(name: str, default: str) -> str:
    raw = os.getenv(name, '').strip().replace('_', '-').lower()
    return _LIVE_TRANSLATE_CODES.get(raw) or _LIVE_TRANSLATE_CODES.get(raw.split('-')[0]) or default


GEMINI_LIVE_TRANSLATE_MODEL = os.getenv('GEMINI_LIVE_TRANSLATE_MODEL', 'gemini-4-live-translate').strip()
if 'live-translate' not in GEMINI_LIVE_TRANSLATE_MODEL.lower():
    GEMINI_LIVE_TRANSLATE_MODEL = 'gemini-4-live-translate'
LIVE_INTERPRETER_LANG_A = _live_lang('LIVE_INTERPRETER_LANG_A', '')
LIVE_INTERPRETER_LANG_B = _live_lang('LIVE_INTERPRETER_LANG_B', 'en')


def live_interpreter_pair(support: str) -> tuple[str, str]:
    a = LIVE_INTERPRETER_LANG_A or _LIVE_TRANSLATE_CODES.get(str(support).lower()) or 'en'
    b = LIVE_INTERPRETER_LANG_B
    if a == b:
        return 'vi', 'en'
    return a, b


LIVE_INTERPRETER_MODE = os.getenv('LIVE_INTERPRETER_MODE', 'auto').strip().lower()
if LIVE_INTERPRETER_MODE not in {'auto', 'a2b', 'b2a'}:
    LIVE_INTERPRETER_MODE = 'auto'
LIVE_INTERPRETER_TUNING = {
    'sendChunkMs': _tr_int('LIVE_INTERPRETER_CHUNK_MS', 100, 40, 200),
    'backlogMs': _tr_int('LIVE_INTERPRETER_BACKLOG_MS', 8000, 0, 20000),
    'silenceGate': _tr_bool('LIVE_INTERPRETER_SILENCE_GATE', False),
    'tailMs': _tr_int('LIVE_INTERPRETER_TAIL_MS', 1200, 300, 4000),
    'keepaliveMs': _tr_int('LIVE_INTERPRETER_KEEPALIVE_MS', 8000, 0, 30000),
    'streamEnd': _tr_bool('LIVE_INTERPRETER_STREAM_END', False),
    'segmentIdleMs': _tr_int('LIVE_INTERPRETER_SEGMENT_IDLE_MS', 1600, 500, 6000),
    'maxHoldMs': _tr_int('LIVE_INTERPRETER_MAX_HOLD_MS', 8000, 0, 20000),
    'maxReconnects': _tr_int('LIVE_INTERPRETER_MAX_RECONNECTS', 6, 0, 12),
    'rotateMs': _tr_int('LIVE_INTERPRETER_ROTATE_SEC', 0, 0, 3600) * 1000,
    'idleSleepMs': _tr_int('LIVE_INTERPRETER_IDLE_SLEEP_SEC', 300, 0, 3600) * 1000,
    'pauseDisconnectMs': _tr_int('LIVE_INTERPRETER_PAUSE_DISCONNECT_SEC', 45, 5, 600) * 1000,
}


_GEMINI_DEPRECATED_TEXT_MODELS = {
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
}
_GEMINI_TEXT_DEFAULT = (
    'gemini-3.5-flash-lite,'
    'gemini-3.1-flash-lite,'
    'gemini-3.5-flash,'
    'gemini-3.7-flash,'
    'gemini-3.8-flash,'
    'gemini-3.6-flash,'
    'gemini-flash-lite-latest,'
    'gemini-flash-latest'
)
GEMINI_TEXT_MODELS = [
    x.strip() for x in os.getenv('GEMINI_TEXT_MODELS', _GEMINI_TEXT_DEFAULT).split(',')
    if x.strip() and x.strip() not in _GEMINI_DEPRECATED_TEXT_MODELS
]
_GEMINI_TTS_DEFAULT = (
    'gemini-3.8-flash-lite-tts,'
    'gemini-3.8-flash-tts,'
    'gemini-3.1-flash-tts-preview,'
    'gemini-2.5-flash-preview-tts'
)


_TTS_MODEL_ALIASES = {
    'gemini-3.1-flash-tts': 'gemini-3.1-flash-tts-preview',
    'gemini-2.5-flash-tts': 'gemini-2.5-flash-preview-tts',
}
GEMINI_TTS_MODELS = []
for _tts_model in os.getenv('GEMINI_TTS_MODELS', _GEMINI_TTS_DEFAULT).split(','):
    _tts_model = _TTS_MODEL_ALIASES.get(_tts_model.strip(), _tts_model.strip())
    if _tts_model and _tts_model not in GEMINI_TTS_MODELS:
        GEMINI_TTS_MODELS.append(_tts_model)

for _tts_model in ('gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'):
    if _tts_model not in GEMINI_TTS_MODELS:
        GEMINI_TTS_MODELS.append(_tts_model)
GEMINI_TTS_VOICES = [
    x.strip() for x in os.getenv(
        'GEMINI_TTS_VOICES',
        'Kore,Achernar,Algenib,Enceladus,Fenrir',
    ).split(',') if x.strip()
]

GEMINI_JSON_MAX_OUTPUT_TOKENS = _tr_int('GEMINI_JSON_MAX_OUTPUT_TOKENS', 32768, 8192, 65536)
VIP_LESSON_MAX_OUTPUT_TOKENS = _tr_int('VIP_LESSON_MAX_OUTPUT_TOKENS', 32768, 8192, 65536)
VIP_LESSON_TEXT_TIMEOUT_MS = _tr_int('VIP_LESSON_TEXT_TIMEOUT_MS', 240000, 30000, 600000)
VIP_LESSON_TTS_TIMEOUT_MS = _tr_int('VIP_LESSON_TTS_TIMEOUT_MS', 120000, 30000, 600000)
VIP_LESSON_MAX_GEMINI_CALLS = _tr_int('VIP_LESSON_MAX_GEMINI_CALLS', 6, 2, 12)
VIP_LESSON_KEEP_DAYS = _tr_int('VIP_LESSON_KEEP_DAYS', 0, 0, 3650)
VIP_LESSON_FAILED_KEEP_HOURS = _tr_int('VIP_LESSON_FAILED_KEEP_HOURS', 24, 1, 720)
VIP_LESSON_STALE_MINUTES = _tr_int('VIP_LESSON_STALE_MINUTES', 20, 5, 240)
VIP_LESSON_MAX_PER_USER = _tr_int('VIP_LESSON_MAX_PER_USER', 0, 0, 100000)
VIP_LESSON_IMAGE_TIMEOUT_SEC = _tr_int('VIP_LESSON_IMAGE_TIMEOUT_SEC', 200, 30, 600)
VIP_LESSON_DIR = DATA_DIR / 'vip_lessons'


CF_TOKENS = indexed_env('CLOUDFLARE_API_TOKEN_')
CF_ACCOUNTS = indexed_env('CLOUDFLARE_ACCOUNT_ID_')
legacy_cf_token = os.getenv('CLOUDFLARE_API_TOKEN', '').strip()
legacy_cf_account = os.getenv('CLOUDFLARE_ACCOUNT_ID', '').strip()
if legacy_cf_token and -1 not in CF_TOKENS:
    CF_TOKENS[-1] = legacy_cf_token
if legacy_cf_account and -1 not in CF_ACCOUNTS:
    CF_ACCOUNTS[-1] = legacy_cf_account

CLOUDFLARE_CREDENTIALS = [
    (idx, CF_TOKENS[idx], CF_ACCOUNTS[idx])
    for idx in sorted(CF_TOKENS)
    if CF_TOKENS.get(idx) and CF_ACCOUNTS.get(idx)
]
CLOUDFLARE_TOKENS = [token for _, token, _ in CLOUDFLARE_CREDENTIALS]

CLOUDFLARE_ACCOUNT_ID = os.getenv('CLOUDFLARE_ACCOUNT_ID', '').strip()
if not CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_CREDENTIALS:
    CLOUDFLARE_ACCOUNT_ID = CLOUDFLARE_CREDENTIALS[0][2]
CLOUDFLARE_IMAGE_MODEL = os.getenv(
    'CLOUDFLARE_IMAGE_MODEL',
    '@cf/black-forest-labs/flux-2-klein-4b',
).strip()

DEFAULT_LEVEL = os.getenv('DEFAULT_LEVEL', 'A1').upper()
DEFAULT_LANGUAGE = os.getenv('DEFAULT_LANGUAGE', 'vi')
AI_MAX_CONCURRENT = max(1, int(os.getenv('AI_MAX_CONCURRENT', '20')))
AI_MAX_QUEUE_WAIT = max(1, int(os.getenv('AI_MAX_QUEUE_WAIT', '120')))
DB_BUSY_TIMEOUT_MS = max(1000, int(os.getenv('DB_BUSY_TIMEOUT_MS', '30000')))
WEBAPP_BASE_URL = os.getenv('WEBAPP_BASE_URL', '').strip().rstrip('/')


LESSON_FACTORY_INTERVAL_MINUTES = int(os.getenv('LESSON_FACTORY_INTERVAL_MINUTES', '30'))
LESSON_FACTORY_STARTUP_DELAY_SECONDS = int(os.getenv('LESSON_FACTORY_STARTUP_DELAY_SECONDS', '5'))
LESSON_FACTORY_PREGENERATE_AUDIO = os.getenv('LESSON_FACTORY_PREGENERATE_AUDIO', 'true').strip().lower() in {'1', 'true', 'yes', 'on'}
LESSON_FACTORY_PREGENERATE_IMAGE = os.getenv('LESSON_FACTORY_PREGENERATE_IMAGE', 'true').strip().lower() in {'1', 'true', 'yes', 'on'}






