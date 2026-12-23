import hashlib
import io
import re
import shutil
import threading
import wave

from system import config, learner, tts, vocab6000 as v6

ACCENTS = ('us', 'uk')
LANG = {'us': 'en-US', 'uk': 'en-GB'}
STYLE = {
    'us': 'General American English accent, clear neutral dictionary pronunciation, steady pace',
    'uk': 'Standard British English accent, clear neutral dictionary pronunciation, steady pace',
}
KEY_RE = re.compile(r'^t(\d{2})(us|uk)([0-9a-f]{12})$')
PART_WORDS = 200
LEAD_MS = 200
GAP_MS = 300
TAIL_MS = 300
PAD_START_WIN = 5
PAD_END_WIN = 7
MIN_GAP_WIN = 8
MIN_CUT_WIN = 12
BLIP_WIN = 4
CLEAR_RATIO = 1.15
MIN_CUT_SHARE = 0.4
MIN_WORD_MS = 120
MAX_WORD_MS = 3200

_CLEANED = set()
_CLEAN_LOCK = threading.Lock()


def drop_day_audio():
    key = str(getattr(learner, 'DB_PATH', ''))
    with _CLEAN_LOCK:
        if key in _CLEANED:
            return
        c = learner.db()
        try:
            c.executescript('DROP TABLE IF EXISTS v6_word_clip; DROP TABLE IF EXISTS v6_list_audio;')
            c.commit()
        finally:
            c.close()
        shutil.rmtree(config.DATA_DIR / 'v6_list_audio', ignore_errors=True)
        _CLEANED.add(key)


def accent_of(chat_id):
    a = str(v6.get_settings(chat_id).get('accent') or 'us')
    return a if a in ACCENTS else 'us'


def topic_ids(num):
    tid = f'T{int(num):02d}'
    return [wid for wid, w in v6.index().items() if w['topic_id'] == tid]


def digest(ids):
    return hashlib.sha256(','.join(ids).encode('utf-8')).hexdigest()[:12]


def key_for(num, accent):
    ids = topic_ids(num)
    if accent not in ACCENTS or not ids:
        raise ValueError('key')
    return f't{int(num):02d}{accent}{digest(ids)}'


def parse_key(key):
    m = KEY_RE.match(str(key or ''))
    if not m:
        return None
    num, accent = int(m.group(1)), m.group(2)
    try:
        return (num, accent) if key_for(num, accent) == key else None
    except ValueError:
        return None


def catalog():
    groups = {}
    for wid, w in v6.index().items():
        groups.setdefault(w['topic_id'], []).append((wid, w['word']))
    return [{'topic': tid, 'num': int(tid[1:]), 'digest': digest([x for x, _ in rows]), 'ids': [x for x, _ in rows], 'words': [w for _, w in rows]}
            for tid, rows in sorted(groups.items())]


def speech_text(words):
    return ' <long pause> '.join(w if w.endswith('.') else w + '.' for w in words)


def voice_for(num):
    voices = list(config.GEMINI_TTS_VOICES) or ['Kore']
    return voices[(int(num) - 1) % len(voices)]


def part_request(key, start, count):
    parsed = parse_key(key)
    if not parsed:
        raise ValueError('key')
    num, accent = parsed
    start, count = int(start), int(count)
    ids = topic_ids(num)[max(0, start):max(0, start) + count]
    if start < 0 or not 1 <= count <= PART_WORDS or len(ids) != count:
        raise ValueError('range')
    words = [v6.index()[x]['word'] for x in ids]
    return {'ids': ids, 'words': words, 'args': (speech_text(words), LANG[accent], STYLE[accent], voice_for(num))}


def _wav(pcm, rate, channels):
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(bytes(pcm))
    return buf.getvalue()


def word_bounds(frames, rate, channels, words):
    found = tts.voice_map(frames, rate, channels, MIN_GAP_WIN)
    if not found:
        return None
    voiced, raw, first, last, win, n = found
    gaps = []
    for a, b in raw:
        if gaps and voiced[a] - voiced[gaps[-1][1]] < BLIP_WIN:
            gaps[-1] = (gaps[-1][0], b)
        else:
            gaps.append((a, b))
    need = len(words) - 1
    if len(gaps) < need:
        return None
    ranked = sorted(gaps, key=lambda g: g[0] - g[1])
    size = [b - a for a, b in ranked]
    if need and (size[need - 1] < max(MIN_CUT_WIN, MIN_CUT_SHARE * size[need // 2]) or (len(size) > need and size[need - 1] < CLEAR_RATIO * size[need])):
        return None
    cuts = sorted(ranked[:need])
    bounds = list(zip([first] + [b for _, b in cuts], [a for a, _ in cuts] + [last]))
    spoken = [voiced[b] - voiced[a] for a, b in bounds]
    weights = [tts.speech_weight(w) for w in words]
    for got, weight in zip(spoken, weights):
        expected = sum(spoken) * weight / sum(weights)
        if got < 5 or not 0.4 <= (got + 15) / (expected + 15) <= 2.5:
            return None
    return bounds, win, n


def split_words(data, words):
    read = tts.read_pcm(data)
    if not read or not words:
        return None
    frames, (rate, channels) = read
    found = word_bounds(frames, rate, channels, list(words))
    if not found:
        return None
    bounds, win, n = found
    frame = 2 * channels
    pieces = [frames[max(0, a - PAD_START_WIN) * win * frame:min(n, b + PAD_END_WIN) * win * frame] for a, b in bounds]
    for p in pieces:
        if not MIN_WORD_MS <= len(p) / frame * 1000 / rate <= MAX_WORD_MS:
            return None

    def silence(ms):
        return bytes(round(rate * ms / 1000) * frame)

    out = bytearray(silence(LEAD_MS))
    segs = []
    for i, p in enumerate(pieces):
        start = len(out) // frame
        out += p
        segs.append([round(start * 1000 / rate), round(len(out) // frame * 1000 / rate)])
        out += silence(GAP_MS if i < len(pieces) - 1 else TAIL_MS)
    return _wav(out, rate, channels), segs


def list_meta(ids, accent):
    return {'v6list': {'accent': accent, 'words': [{'id': x, 'w': v6.index()[x]['word']} for x in ids if x in v6.index()]}}


def spoken(word_id):
    w = v6.word(word_id)
    if not w:
        return None
    extra = {} if w.get('example_en') else v6.get_enrichment(word_id) or {}
    return {'id': word_id, 'word': w['word'], 'example': w.get('example_en') or extra.get('example_en') or ''}
