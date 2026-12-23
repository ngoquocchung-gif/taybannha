import hashlib
import io
import re
import wave
from functools import lru_cache

from system import config, i18n, tts, words

VERSION = 1
STYLE = 'clear neutral dictionary pronunciation, steady pace'
KEY_RE = re.compile(r'^d(\d{2,3})-(es-MX|es-ES)-([A-Za-z]{2,20})-([0-9a-f]{12})$')
LEAD_MS, GAP_MS, TAIL_MS = 200, 400, 300
PAD_START_WIN, PAD_END_WIN = 5, 7
MIN_GAP_WIN, MIN_CUT_WIN, BLIP_WIN = 8, 12, 4
CLEAR_RATIO, MIN_CUT_SHARE = 1.15, 0.4
MIN_WORD_MS, MAX_WORD_MS = 120, 3200


def locales():
    return tuple(i18n.registry()['targetLocales'])


def text_of(item, locale):
    return item['es'] if isinstance(item['es'], str) else item['es'][locale]


def voice_for(day):
    voices = list(config.GEMINI_TTS_VOICES) or ['Kore']
    return voices[(int(day) - 1) % len(voices)]


def source_for(day, locale):
    return f'{VERSION}|{voice_for(day)}|{STYLE}|{words.digest_source(day, locale)}'


@lru_cache(maxsize=64)
def key_for(day, locale):
    if locale not in locales():
        raise ValueError('locale')
    return f'd{int(day):02d}-{locale}-{voice_for(day)}-{hashlib.sha256(source_for(day, locale).encode("utf-8")).hexdigest()[:12]}'


def parse_key(key):
    m = KEY_RE.match(str(key or ''))
    try:
        if m and key_for(int(m.group(1)), m.group(2)) == key:
            return int(m.group(1)), m.group(2)
    except ValueError:
        return None
    return None


def catalog():
    return {loc: [{'day': n, 'key': key_for(n, loc), 'ids': ids, 'source': source_for(n, loc)} for n, ids in enumerate(words.plan()['days'], 1)] for loc in locales()}


def speech_text(texts):
    return ' <long pause> '.join(t if t[-1] in '.?!' else t + '.' for t in texts)


def part_request(key, start, count):
    parsed = parse_key(key)
    if not parsed or type(start) is not int or type(count) is not int:
        raise ValueError('key')
    day, locale = parsed
    rows = words.day_items(day)[max(0, start):max(0, start) + count]
    if start < 0 or count < 1 or len(rows) != count:
        raise ValueError('range')
    texts = [text_of(x, locale) for x in rows]
    return {'ids': [x['id'] for x in rows], 'texts': texts, 'args': (speech_text(texts), locale, STYLE, voice_for(day))}


def _wav(pcm, rate, channels):
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(bytes(pcm))
    return buf.getvalue()


def word_bounds(frames, rate, channels, texts):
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
    need = len(texts) - 1
    if len(gaps) < need:
        return None
    ranked = sorted(gaps, key=lambda g: g[0] - g[1])
    size = [b - a for a, b in ranked]
    if need and (size[need - 1] < max(MIN_CUT_WIN, MIN_CUT_SHARE * size[need // 2]) or (len(size) > need and size[need - 1] < CLEAR_RATIO * size[need])):
        return None
    cuts = sorted(ranked[:need])
    bounds = list(zip([first] + [b for _, b in cuts], [a for a, _ in cuts] + [last]))
    spoken = [voiced[b] - voiced[a] for a, b in bounds]
    weights = [tts.speech_weight(t) for t in texts]
    for got, weight in zip(spoken, weights):
        expected = sum(spoken) * weight / sum(weights)
        if got < 5 or not 0.4 <= (got + 15) / (expected + 15) <= 2.5:
            return None
    return bounds, win, n


def split_words(data, texts):
    read = tts.read_pcm(data)
    if not read or not texts:
        return None
    frames, (rate, channels) = read
    found = word_bounds(frames, rate, channels, list(texts))
    if not found:
        return None
    bounds, win, n = found
    frame = 2 * channels
    pieces = [frames[max(0, a - PAD_START_WIN) * win * frame:min(n, b + PAD_END_WIN) * win * frame] for a, b in bounds]
    if any(not MIN_WORD_MS <= len(p) / frame * 1000 / rate <= MAX_WORD_MS for p in pieces):
        return None

    def silence(ms):
        return bytes(round(rate * ms / 1000) * frame)

    out, segs = bytearray(silence(LEAD_MS)), []
    for i, p in enumerate(pieces):
        start = len(out) // frame
        out += p
        segs.append([round(start * 1000 / rate), round(len(out) // frame * 1000 / rate)])
        out += silence(GAP_MS if i < len(pieces) - 1 else TAIL_MS)
    return _wav(out, rate, channels), segs
