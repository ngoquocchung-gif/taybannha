import asyncio
import base64
import binascii
import hashlib
import json
import os
import random
import re
import threading
import time

from aiohttp import web

from system import community_library, config, i18n, language, learner
from system.live_webapp import _current_user, _json_body

_NO_CACHE = {'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', 'Pragma': 'no-cache', 'Expires': '0'}
LEVELS = ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')
_MAX_AUDIO_BODY = 12 * 1024 * 1024
_MAX_TEXT_BODY = 64 * 1024

SPEAK_PLAN = {'A1': (45, 2, 30), 'A2': (45, 8, 40), 'B1': (40, 30, 60), 'B2': (30, 45, 80), 'C1': (25, 60, 100), 'C2': (20, 75, 120)}
WRITE_TARGET = {'A1': (1, 40), 'A2': (15, 80), 'B1': (80, 130), 'B2': (120, 180), 'C1': (160, 240), 'C2': (200, 300)}
SPEAK_WPM = {'A1': (60, 95), 'A2': (75, 110), 'B1': (90, 125), 'B2': (110, 145), 'C1': (125, 160), 'C2': (135, 170)}

PICTURE_SCENES = [
    ('A busy street market in the morning with fruit stalls, a seller weighing oranges and customers carrying bags',
     'Một khu chợ đông người buổi sáng: sạp trái cây, người bán đang cân cam, khách xách túi đi mua sắm.',
     [('puesto', 'sạp hàng'), ('vendedor', 'người bán'), ('pesar', 'cân'), ('cliente', 'khách hàng'), ('bolsa', 'túi'), ('lleno de gente', 'đông đúc')]),
    ('A modern office where a woman presents a chart to three colleagues sitting around a table with laptops',
     'Một văn phòng hiện đại: một chị đang trình bày biểu đồ cho ba đồng nghiệp ngồi quanh bàn có máy tính xách tay.',
     [('presentar', 'trình bày'), ('gráfico', 'biểu đồ'), ('compañero de trabajo', 'đồng nghiệp'), (('laptop', 'portátil'), 'máy tính xách tay'), ('reunión', 'cuộc họp'), ('concentrado', 'tập trung')]),
    ('A family having a picnic in a green park, a dog running after a ball and children flying a kite',
     'Một gia đình đi dã ngoại ở công viên xanh: chú chó chạy theo quả bóng, bọn trẻ đang thả diều.',
     [('pícnic', 'dã ngoại'), ('manta', 'tấm trải'), ('cometa', 'con diều'), ('perseguir', 'đuổi theo'), ('césped', 'cỏ'), ('alegre', 'vui vẻ')]),
    ('A small cafe on a rainy day, a barista making coffee and a student studying by the window',
     'Một quán cà phê nhỏ ngày mưa: nhân viên đang pha cà phê, một bạn sinh viên ngồi học bên cửa sổ.',
     [('barista', 'người pha chế'), ('lluvioso', 'có mưa'), ('ventana', 'cửa sổ'), ('acogedor', 'ấm cúng'), ('taza', 'cốc'), ('estudiar', 'học bài')]),
    ('A train station platform with travellers holding suitcases, a departure board and a train arriving',
     'Sân ga tàu: hành khách kéo vali, bảng giờ tàu chạy và một đoàn tàu đang vào ga.',
     [('andén', 'sân ga'), ('maleta', 'va li'), ('panel de salidas', 'bảng giờ tàu'), ('llegar', 'đến nơi'), ('pasajero', 'hành khách'), ('esperar', 'chờ')]),
    ('A kitchen where a father and his daughter are cooking noodles together, vegetables on the counter',
     'Trong bếp, bố và con gái đang cùng nấu mì, rau củ bày trên kệ bếp.',
     [('cocinar', 'nấu ăn'), ('fideos', 'mì'), ('encimera', 'kệ bếp'), ('verduras', 'rau củ'), ('remover', 'khuấy'), ('delantal', 'tạp dề')]),
    ('A beach at sunset with people swimming, a couple walking along the sand and a fishing boat far away',
     'Bãi biển lúc hoàng hôn: người đang bơi, một cặp đôi đi dạo trên cát, xa xa có chiếc thuyền đánh cá.',
     [('atardecer', 'hoàng hôn'), ('arena', 'cát'), ('ola', 'sóng'), ('barco de pesca', 'thuyền đánh cá'), ('pareja', 'cặp đôi'), ('tranquilo', 'yên bình')]),
    ('A school classroom where a teacher points at the whiteboard and students raise their hands',
     'Một lớp học: cô giáo chỉ lên bảng trắng, học sinh giơ tay phát biểu.',
     [(('pizarrón', 'pizarra'), 'bảng trắng'), ('levantar la mano', 'giơ tay'), (('escritorio', 'pupitre'), 'bàn học'), ('uniforme', 'đồng phục'), ('clase', 'bài học'), ('entusiasmado', 'háo hức')]),
    ('A small clinic where a doctor talks to a young patient while a nurse writes notes at a desk',
     'Một phòng khám nhỏ: bác sĩ trò chuyện với một bệnh nhân trẻ, y tá ghi chép ở bàn.',
     [('doctora', 'bác sĩ'), ('paciente', 'bệnh nhân'), ('enfermero', 'y tá'), ('revisión médica', 'khám sức khỏe'), ('notas', 'ghi chú'), ('tranquilizar', 'trấn an')]),
    ('A busy airport check-in counter with passengers queuing, a clerk weighing a suitcase and a child sitting on a trolley',
     'Quầy làm thủ tục ở sân bay đông người: hành khách xếp hàng, nhân viên cân va li, một em bé ngồi trên xe đẩy.',
     [('hacer fila', 'xếp hàng'), (('documentar', 'facturar'), 'làm thủ tục'), ('equipaje', 'hành lý'), ('carrito', 'xe đẩy'), ('empleado', 'nhân viên'), ('impaciente', 'sốt ruột')]),
    ('A supermarket aisle where a man compares two boxes of cereal while a woman pushes a trolley with a toddler',
     'Lối đi trong siêu thị: một người đàn ông so sánh hai hộp ngũ cốc, một người phụ nữ đẩy xe có em bé.',
     [('pasillo', 'lối đi'), ('estante', 'kệ hàng'), ('comparar', 'so sánh'), ('carrito', 'xe đẩy'), ('niño pequeño', 'em bé tập đi'), ('etiqueta', 'nhãn')]),
    ('A city park in autumn with a runner, an old man feeding pigeons and two friends taking a selfie',
     'Công viên thành phố mùa thu: một người chạy bộ, ông cụ cho chim bồ câu ăn, hai người bạn chụp ảnh tự sướng.',
     [('otoño', 'mùa thu'), ('hojas caídas', 'lá rụng'), ('paloma', 'chim bồ câu'), ('selfi', 'ảnh tự sướng'), ('correr', 'chạy bộ'), (('banca', 'banco'), 'ghế đá')]),
    ('A computer room at a school where students work in pairs and a teacher helps one of them',
     'Phòng máy tính ở trường: học sinh làm việc theo cặp, thầy giáo giúp một bạn.',
     [('pantalla', 'màn hình'), ('teclado', 'bàn phím'), ('en parejas', 'theo cặp'), ('ayudar', 'giúp đỡ'), ('concentrarse', 'tập trung'), ('proyecto', 'dự án')]),
    ('A small bakery early in the morning with a baker taking bread out of the oven and a customer waiting at the counter',
     'Tiệm bánh nhỏ buổi sáng sớm: thợ làm bánh lấy bánh mì ra khỏi lò, một khách chờ ở quầy.',
     [('panadería', 'tiệm bánh'), ('horno', 'lò nướng'), ('barra de pan', 'ổ bánh mì'), ('dorado', 'vàng ươm'), ('mostrador', 'quầy'), ('olor', 'mùi thơm')]),
    ('A rainy bus stop with people holding umbrellas, a bus arriving and a boy reading a book',
     'Trạm xe buýt ngày mưa: mọi người cầm ô, xe buýt đang đến, một cậu bé đọc sách.',
     [('paraguas', 'cái ô'), ('parada de autobús', 'trạm xe buýt'), ('charco', 'vũng nước'), ('empapado', 'ướt sũng'), ('viajero', 'người đi làm'), ('gris', 'ảm đạm')]),
    ('A family dinner at home with grandparents, parents and children sharing dishes and laughing',
     'Bữa tối gia đình: ông bà, bố mẹ và các con cùng chia sẻ món ăn và cười nói.',
     [('platos', 'các món ăn'), ('compartir', 'chia sẻ'), ('abuelos', 'ông bà'), ('palillos', 'đũa'), ('reír', 'cười'), ('cálido', 'ấm áp')]),
]
PICTURE_HINTS = ['Hay…', 'Al fondo…', 'A la izquierda / A la derecha…', 'Está + -ando / -iendo…', 'Parece que…', 'Creo que se siente… porque…']
PICTURE_TASK = 'Describe la imagen: qué ves, quiénes están y qué hacen.'

QUIZ_TOPICS = {
    'vocab': 'vocabulary', 'grammar': 'grammar', 'listening': 'listening comprehension', 'mixed': 'mixed Spanish skills',
}
QUIZ_LABELS = {'vocab': 'Từ vựng', 'grammar': 'Ngữ pháp', 'listening': 'Nghe hiểu', 'mixed': 'Tổng hợp'}

_WORD = re.compile(r"[^\W\d_]+(?:['’-][^\W\d_]+)*")
_LOCKS = {}
_TTS_CACHE = {}


def _uid(request):
    return int(_current_user(request)['id'])


def _ok(data=None, status=200):
    body = {'ok': True, 'support_lang': language.language_context()['support']}
    if data:
        body.update(data)
    return web.json_response(body, status=status, headers=_NO_CACHE)


def _t(key, **v):
    return i18n.tr(key, _ns='app', **v)


def _quiz_label(topic, label):
    return _t('qz.' + topic) if topic in QUIZ_LABELS else (label or _t('qz.title'))


def _err(error, message, status=400):
    return web.json_response({'ok': False, 'error': error, 'message': message}, status=status, headers=_NO_CACHE)


def _why(exc):
    t = str(exc or '')
    low = t.lower()
    if re.search(r'429|quota|rate.?limit|resource_exhausted|hết lượt', low):
        return _t('wp.rate')
    if re.search(r'overloaded|503|unavailable|high demand|quá tải', low):
        return _t('wp.overload')
    if re.search(r'no gemini key|chưa có key|thiếu key|api.?key|401|403|permission', low):
        return _t('wp.bad_key')
    if re.search(r'fetch|network|mạng|timed? ?out|timeout|econn|offline|connection', low):
        return _t('wp.net')
    return _t('wp.ai_fail')


def _clean_level(value, fallback='A2'):
    v = str(value or '').strip().upper()
    return v if v in LEVELS else (fallback if fallback in LEVELS else 'A2')


def _student(uid):
    s = learner.get_student(uid)
    s = dict(s)
    s['level'] = _clean_level(s.get('level'), config.DEFAULT_LEVEL)
    return s


def _lock(name):
    lk = _LOCKS.get(name)
    if lk is None:
        lk = _LOCKS[name] = asyncio.Lock()
    return lk


def _rows(sql, args=()):
    with learner.LOCK:
        c = learner.db()
        try:
            return [dict(r) for r in c.execute(sql, args).fetchall()]
        finally:
            c.close()


def _loads(value, default):
    try:
        v = json.loads(value) if isinstance(value, str) else value
        return v if isinstance(v, type(default)) else default
    except Exception:
        return default


def _num(v, lo=0.0, hi=10.0):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    if x != x:
        return None
    return max(lo, min(hi, x))


def _scores(raw, keys):
    out = {}
    if isinstance(raw, dict):
        for k in keys:
            x = _num(raw.get(k))
            if x is not None:
                out[k] = round(x, 1)
    return out


def _str_list(v, n, width=160):
    if not isinstance(v, list):
        return []
    return [str(x).strip()[:width] for x in v[:n] if str(x or '').strip()]


def _b64_audio(raw):
    s = str(raw or '')
    if ',' in s[:80] and s.startswith('data:'):
        s = s.split(',', 1)[1]
    try:
        return base64.b64decode(s, validate=False)
    except (binascii.Error, ValueError):
        return b''


def _audio_mime(data):
    head = bytes(data[:4])
    if head == b'RIFF':
        return 'audio/wav'
    if head[:3] == b'ID3' or (len(head) >= 2 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0):
        return 'audio/mpeg'
    if head == b'OggS':
        return 'audio/ogg'
    return 'audio/mpeg'


def _image_mime(data):
    head = bytes(data[:4])
    if head[:2] == b'\xff\xd8':
        return 'image/jpeg'
    if head == b'\x89PNG':
        return 'image/png'
    if head == b'RIFF':
        return 'image/webp'
    return 'image/png'


def _ch_list(ch, key, n, width):
    v = ch.get(key)
    if not isinstance(v, list):
        v = _loads(ch.get(key + '_json'), [])
    return _str_list(v, n, width)


async def _guard(tag, fn):
    try:
        return await fn()
    except web.HTTPException as exc:
        return web.json_response({'ok': False, 'error': 'bad_request', 'message': exc.text or _t('pw.invalid')}, status=exc.status, headers=_NO_CACHE)
    except _UserError as exc:
        return _err(exc.code, exc.message, exc.status)
    except Exception as exc:
        config.logger.exception('[Practice] %s failed: %s', tag, str(exc)[:300])
        return _err('ai_failed', _why(exc), 502)


class _UserError(Exception):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


def _skill_stats(uid, skill):
    if skill == 'speaking':
        s = learner.speaking_stats(uid)
        recent = _rows("SELECT t.score, s.title, s.mode, t.created_at FROM speaking_turns t JOIN speaking_sessions s ON s.id=t.session_id "
                       "WHERE t.chat_id=? AND t.score IS NOT NULL ORDER BY t.id DESC LIMIT 12", (uid,))
        return {'turns': s['turns'], 'sessions': s['sessions'], 'avg': round(s['avg_score'], 1), 'best': round(s['best_score'], 1), 'recent': recent}
    if skill == 'listening':
        s = learner.listening_stats(uid)
        recent = _rows("SELECT title, topic, level, score, completed_at FROM listening_attempts WHERE chat_id=? AND status='completed' ORDER BY id DESC LIMIT 12", (uid,))
        return {'attempts': s['attempts'], 'completed': s['completed'], 'avg': round(s['avg']), 'best': round(s['best']), 'recent': recent}
    if skill == 'writing':
        s = learner.writing_stats(uid)
        recent = _rows("SELECT title, mode, score, created_at FROM writing_attempts WHERE chat_id=? AND status='completed' ORDER BY id DESC LIMIT 12", (uid,))
        return {'attempts': s['attempts'], 'completed': s['completed'], 'avg': round(s['avg'], 1), 'best': round(s['best'], 1), 'recent': recent}
    if skill == 'quiz':
        row = _rows("SELECT COUNT(*) n, AVG(score) avg, MAX(score) best FROM sessions WHERE chat_id=? AND mode='quiz'", (uid,))[0]
        recent = _rows("SELECT summary, score, created_at FROM sessions WHERE chat_id=? AND mode='quiz' ORDER BY id DESC LIMIT 12", (uid,))
        return {'rounds': int(row['n'] or 0), 'avg': round(float(row['avg'] or 0)), 'best': round(float(row['best'] or 0)), 'recent': recent}
    return {}


async def overview_api(request):
    async def run():
        uid = _uid(request)
        skill = str(request.query.get('skill') or '').lower()
        s = _student(uid)
        out = {'profile': {'level': s['level'], 'target_level': s.get('target_level') or 'B1', 'goal': s.get('goal') or '', 'name': config.LOCAL_USER_NAME or ''}}
        for sk in (skill,) if skill in ('speaking', 'listening', 'writing', 'quiz') else ('speaking', 'listening', 'writing', 'quiz'):
            out[sk] = await asyncio.to_thread(_skill_stats, uid, sk)
        out['plan'] = {'speak': dict(zip(('prep', 'min', 'max'), SPEAK_PLAN[s['level']])), 'write': dict(zip(('min', 'max'), WRITE_TARGET[s['level']])),
                       'wpm': dict(zip(('low', 'high'), SPEAK_WPM[s['level']]))}
        return _ok(out)
    return await _guard('overview', run)


async def tts_api(request):
    async def run():
        data = await _json_body(request, _MAX_TEXT_BODY)
        text = re.sub(r'\s+', ' ', str(data.get('text') or '')).strip()
        if not text:
            raise _UserError('empty', _t('pw.no_text'))
        text = text[:600]
        locale = language.language_context()['target_locale']
        key = hashlib.sha1(f'{locale}|{text}'.encode('utf-8')).hexdigest()
        hit = _TTS_CACHE.get(key)
        if hit is None:
            from system import tts
            wav, voice = await asyncio.to_thread(tts.synthesize_fast, text, locale)
            hit = _TTS_CACHE[key] = (base64.b64encode(wav).decode('ascii'), str(voice or ''))
            while len(_TTS_CACHE) > 24:
                _TTS_CACHE.pop(next(iter(_TTS_CACHE)))
        return _ok({'audio_data': hit[0], 'mime': 'audio/wav', 'voice': hit[1]})
    return await _guard('tts', run)


def _challenge_dict(ch):
    ch = ch or {}
    return {
        'id': ch.get('id'), 'title': ch.get('title') or '', 'prompt_en': ch.get('prompt_en') or '', 'prompt_vi': ch.get('prompt_vi') or '',
        'followups': _ch_list(ch, 'followups', 4, 200), 'vocabulary': _ch_list(ch, 'vocabulary', 8, 60),
        'grammar_focus': ch.get('grammar_focus') or '', 'level': ch.get('level') or '',
    }


_MAX_IMAGES = 16


def _scene_for(ch):
    title = str((ch or {}).get('title') or '')
    n = int(title[4:]) if re.fullmatch(r'pic:\d{1,2}', title) else 0
    if 0 < n <= len(PICTURE_SCENES):
        return PICTURE_SCENES[n - 1]
    return '', '', [(w, '') for w in _ch_list(ch or {}, 'vocabulary', 8, 60)]


def _regional(word):
    if isinstance(word, str):
        return word
    return word[language.language_context()['target_locale'] == 'es-ES']


def _scene_text(scene_en, scene_vi, vocab):
    vocab = [(_regional(w), m) for w, m in vocab]
    lang = i18n.support()
    if lang == 'vi':
        return scene_vi, vocab
    idx = next((i for i, sc in enumerate(PICTURE_SCENES, 1) if sc[0] == scene_en), 0)
    if not idx:
        return scene_en, [(w, '') for w, _ in vocab]
    key = f'bot.picture.s{idx:02d}'
    return i18n.tr(key, _lang=lang), [(w, i18n.tr(f'{key}.w{j}', _lang=lang)) for j, (w, _) in enumerate(vocab, 1)]


def _image_file(challenge_id):
    return config.DATA_DIR / 'practice_images' / ('speaking_%d.bin' % int(challenge_id))


def _image_load(challenge_id):
    if not challenge_id:
        return b''
    try:
        p = _image_file(challenge_id)
        return p.read_bytes() if p.exists() else b''
    except Exception:
        return b''


def _image_save(challenge_id, data):
    if not challenge_id or not data:
        return
    try:
        p = _image_file(challenge_id)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
        files = sorted(p.parent.glob('speaking_*.bin'), key=lambda f: f.stat().st_mtime, reverse=True)
        for old in files[_MAX_IMAGES:]:
            old.unlink()
    except Exception as exc:
        config.logger.warning('[Practice] picture image not stored: %s', str(exc)[:200])


async def _picture_image(challenge_id, scene_en, level, draw=True):
    data = await asyncio.to_thread(_image_load, challenge_id)
    if data:
        return base64.b64encode(data).decode('ascii'), _image_mime(data), ''
    if not draw:
        return '', '', ''
    if not config.CLOUDFLARE_CREDENTIALS:
        return '', '', _t('pw.img_no_token')
    try:
        from system import image
        img = await asyncio.to_thread(image.lesson_image, scene_en, level)
        await asyncio.to_thread(_image_save, challenge_id, img)
        return base64.b64encode(img).decode('ascii'), _image_mime(img), ''
    except Exception as exc:
        config.logger.warning('[Practice] picture generation failed: %s', str(exc)[:300])
        return '', '', _t('pw.img_fail')


async def _picture_payload(challenge, level, sid, scene_en, scene_vi, vocab, draw=True):
    image_b64, image_mime, image_note = await _picture_image((challenge or {}).get('id'), scene_en, level, draw)
    scene_vi, vocab = _scene_text(scene_en, scene_vi, vocab)
    return {
        'session_id': sid, 'kind': 'picture', 'level': level,
        'challenge': {'id': (challenge or {}).get('id'), 'title': _t('sp.picture'), 'prompt_en': (challenge or {}).get('prompt_en') or '',
                      'prompt_vi': _t('sp.pic_prompt'), 'followups': [], 'vocabulary': [w for w, _ in vocab], 'grammar_focus': _t('pw.pic_grammar'), 'level': level},
        'scene_vi': scene_vi, 'vocab': [{'word': w, 'meaning': m} for w, m in vocab], 'hints': PICTURE_HINTS,
        'image_data': image_b64, 'image_mime': image_mime, 'image_note': image_note,
    }


async def _picture_new(uid, level):
    recent = await asyncio.to_thread(learner.recent_speaking_challenges, uid, level, 'picture', 10)
    seen = '|'.join([r.get('title') or '' for r in recent] + [''])
    pool = [i for i, sc in enumerate(PICTURE_SCENES) if f'pic:{i + 1}|' not in seen] or list(range(len(PICTURE_SCENES)))
    idx = random.SystemRandom().choice(pool)
    scene_en, scene_vi, vocab = PICTURE_SCENES[idx]
    title, prompt_en = f'pic:{idx + 1}', PICTURE_TASK
    challenge = None
    try:
        h = learner._speaking_hash(level, 'picture', title, prompt_en)
        challenge = learner.get_speaking_challenge_by_hash(h) or learner.create_speaking_challenge(
            level, 'picture', title, prompt_en, _t('sp.pic_prompt'), [], [_regional(w) for w, _ in vocab], _t('pw.pic_grammar'))
    except Exception as exc:
        config.logger.warning('[Practice] picture challenge not saved: %s', str(exc)[:200])
    sid = learner.start_speaking_session(uid, challenge, mode='picture', title=title)
    return await _picture_payload(challenge or {'title': title, 'prompt_en': prompt_en}, level, sid, scene_en, scene_vi, vocab)


def _speak_fields(out, level):
    out['plan'] = dict(zip(('prep', 'min', 'max'), SPEAK_PLAN[level]))
    out['wpm'] = dict(zip(('low', 'high'), SPEAK_WPM[level]))
    return out


async def _speaking_open(uid, ch, fallback_level):
    level = _clean_level(ch.get('level'), fallback_level)
    if str(ch.get('mode') or '') == 'picture':
        scene_en, scene_vi, vocab = _scene_for(ch)
        sid = learner.start_speaking_session(uid, ch, mode='picture')
        out = await _picture_payload(ch, level, sid, scene_en, scene_vi, vocab)
    else:
        sid = learner.start_speaking_session(uid, ch, mode=ch.get('mode') or 'free')
        out = {'session_id': sid, 'kind': 'task', 'level': level, 'challenge': _challenge_dict(ch)}
    return _speak_fields(out, level)


async def speaking_new_api(request):
    async def run():
        uid = _uid(request)
        data = await _json_body(request, _MAX_TEXT_BODY)
        kind = 'picture' if str(data.get('kind') or '') == 'picture' else 'task'
        level = _student(uid)['level']
        async with _lock('speaking_new'):
            if kind == 'picture':
                out = await _picture_new(uid, level)
            else:
                from commands import speaking as cmd
                ch = await cmd._new_challenge(uid, 'free')
                sid = learner.start_speaking_session(uid, ch, mode='free')
                await asyncio.to_thread(community_library.offer_practice, 'speaking', ch, level)
                out = {'session_id': sid, 'kind': 'task', 'level': level, 'challenge': _challenge_dict(ch)}
        return _ok(_speak_fields(out, level))
    return await _guard('speaking_new', run)


def _speak_extra():
    s = 'simple Spanish' if language.support_is_target() else language.support_name()
    return (' Also include these extra keys in the SAME JSON object: "scores" (object with numeric 0-10 values for grammar, vocabulary, pronunciation, fluency '
            f'and task, where task = how well the answer addresses the speaking task), "highlights" (array of at most 2 short strings in {s} naming what '
            f'the learner did well) and "next_focus" (ONE short sentence in {s}: the single most valuable thing to improve next). Score the communicative '
            'goal, not the length: a short greeting or a two-word order that does what the task asks can score 9 or 10. "pronunciation" means how easily '
            'a listener understands the recording. Seseo, yeísmo, aspirated s and any other natural regional accent are correct and never lower a score. '
            'If the sound is not clear enough to judge pronunciation, leave "pronunciation" out of "scores" and return [] for pronunciation_issues. '
            'Say that r and rr (pero / perro) or the stress (público / publicó) were confused only when it is clearly audible in the recording.')


async def speaking_evaluate_api(request):
    async def run():
        uid = _uid(request)
        data = await _json_body(request, _MAX_AUDIO_BODY)
        typed = re.sub(r'\s+', ' ', str(data.get('text') or '')).strip()[:2000]
        audio = b'' if typed else _b64_audio(data.get('audio_data') or data.get('audio'))
        if not typed and len(audio) < 1000:
            raise _UserError('no_audio', _t('pw.short_audio'))
        seconds = _num(data.get('seconds'), 0, 600) or 0.0
        from system import ai, language, live_teacher, teacher_memory
        student = _student(uid)
        active = await asyncio.to_thread(learner.get_active_speaking_session, uid)
        want = data.get('session_id')
        if not active or (want and int(want) != int(active['id'])):
            raise _UserError('session_expired', _t('pw.session'), 409)
        instruction = language.feedback_prompt(student)
        if active.get('prompt_en'):
            instruction += ('\n\nThe learner is currently practicing this speaking challenge:\nTitle: %s\nTask: %s\nGrammar focus: %s\n'
                            'Evaluate whether the answer addresses the task, but do not punish creative valid answers.'
                            % (active.get('title', ''), active.get('prompt_en', ''), active.get('grammar_focus', '')))
        instruction += _speak_extra()
        try:
            ctx = await asyncio.to_thread(live_teacher.feedback_context, uid)
        except Exception:
            ctx = ''
        if typed:
            result = await asyncio.to_thread(ai.generate_json, ai._feedback_prompt(instruction, ctx, typed), 90)
        else:
            result = await asyncio.to_thread(ai.generate_json_audio, ai._feedback_prompt(instruction, ctx), audio, _audio_mime(audio))
        if not isinstance(result, dict):
            raise RuntimeError('invalid feedback')
        if typed:
            result.update(transcript=typed, pronunciation_feedback='', fluency_feedback='', pronunciation_issues=[],
                          scores={k: v for k, v in (result.get('scores') if isinstance(result.get('scores'), dict) else {}).items() if k not in ('pronunciation', 'fluency')})
        transcript = str(result.get('transcript') or '').strip()
        words = len(_WORD.findall(transcript))
        if not words:
            raise _UserError('no_speech', _t('pw.no_speech'), 422)
        score = _num(result.get('score_10'))
        mode = active.get('mode') or 'free'
        turn_id = None
        try:
            turn_id = learner.create_speaking_turn(active['id'], uid, result, mode=mode, challenge_id=active.get('challenge_id'))
            stats = learner.speaking_stats(uid)
            learner.update_student(uid, speaking=stats['avg_score'], sessions=int(student.get('sessions') or 0) + 1)
        except Exception as exc:
            config.logger.warning('[Practice] speaking persistence failed: %s', str(exc)[:300])
            stats = {'turns': 0, 'sessions': 0, 'avg_score': 0.0, 'best_score': 0.0}
        memory = None
        try:
            memory = await asyncio.to_thread(teacher_memory.record_voice_feedback, uid, result, private=True)
        except Exception as exc:
            config.logger.warning('[Practice] learner memory update failed: %s', str(exc)[:200])
        wpm = round(words / seconds * 60) if seconds >= 3 else None
        out = {
            'turn_id': turn_id, 'typed': bool(typed), 'transcript': transcript, 'words': words, 'seconds': round(seconds, 1), 'wpm': wpm,
            'wpm_band': dict(zip(('low', 'high'), SPEAK_WPM[student['level']])),
            'score': round(score, 1) if score is not None else None, 'cefr': str(result.get('cefr_estimate') or '')[:3],
            'scores': _scores(result.get('scores'), ('grammar', 'vocabulary', 'pronunciation', 'fluency', 'task')),
            'corrected': str(result.get('corrected') or '').strip(), 'natural': str(result.get('natural_version') or result.get('corrected') or '').strip(),
            'retry_sentence': str(result.get('retry_sentence') or result.get('natural_version') or result.get('corrected') or '').strip(),
            'feedback': {k: str(result.get(k + '_feedback') or '').strip() for k in ('grammar', 'vocabulary', 'pronunciation', 'fluency')},
            'encouragement': str(result.get('encouragement') or '').strip(), 'highlights': _str_list(result.get('highlights'), 2, 200),
            'next_focus': str(result.get('next_focus') or '').strip()[:240],
            'mistakes': [{'said': str(m.get('learner_said') or '')[:160], 'fix': str(m.get('corrected') or '')[:160], 'why': str(m.get('explanation') or '')[:240],
                          'type': str(m.get('error_type') or '')[:40], 'impact': str(m.get('impact') or '')[:20]}
                         for m in (result.get('mistakes') or [])[:3] if isinstance(m, dict) and (m.get('learner_said') or m.get('corrected'))],
            'pron': [{'word': str(p.get('word') or '')[:40], 'issue': str(p.get('issue') or '')[:200], 'tip': str(p.get('tip') or '')[:240]}
                     for p in (result.get('pronunciation_issues') or [])[:2] if isinstance(p, dict) and p.get('word')],
            'memory': {'saved': bool(memory and memory.get('saved')), 'recurring': bool(memory and any(x.get('recurring') for x in (memory.get('mistakes') or [])))},
            'stats': {'turns': stats['turns'], 'sessions': stats['sessions'], 'avg': round(stats['avg_score'], 1), 'best': round(stats['best_score'], 1)},
        }
        return _ok(out)
    return await _guard('speaking_evaluate', run)


def _public_questions(questions):
    return [{'question': q.get('question', ''), 'options': list(q.get('options') or [])} for q in questions or []]


def _listening_payload(att, mp3, resume=False):
    out = {
        'attempt_id': att['id'], 'title': att['title'], 'topic': att.get('topic') or '', 'situation': att.get('situation') or '', 'level': att['level'],
        'audio_data': base64.b64encode(mp3).decode('ascii'), 'mime': _audio_mime(mp3),
        'questions': _public_questions(att['questions']), 'vocabulary': att['vocabulary'], 'words': len(str(att.get('transcript') or '').split()),
        'index': 0, 'results': [],
    }
    if resume:
        qs = att['questions']
        out['index'] = min(int(att.get('current_index') or 0), max(0, len(qs) - 1))
        out['results'] = [{'picked': a.get('answer'), 'right': qs[a['index']]['answer'], 'correct': bool(a.get('correct')), 'explanation': qs[a['index']].get('explanation') or ''}
                          for a in att.get('answers') or [] if isinstance(a.get('index'), int) and 0 <= a['index'] < len(qs)]
    return out


async def listening_new_api(request):
    async def run():
        uid = _uid(request)
        data = await _json_body(request, _MAX_TEXT_BODY)
        level = _clean_level(data.get('level'), _student(uid)['level'])
        from commands import listening as cmd
        async with _lock('listening_new'):
            try:
                attempt_id, title, topic, situation, mp3 = await cmd._generate(uid, level)
            except cmd.ListeningError as exc:
                raise _UserError('generate_failed', str(exc), 502)
        learner.start_listening_attempt(attempt_id)
        att = learner.get_listening_attempt(attempt_id)
        lesson_id = (att or {}).get('lesson_id')
        await asyncio.to_thread(community_library.offer_practice, 'listening', dict(att or {}, id=f'L{lesson_id}' if lesson_id else f'A{attempt_id}'), level)
        return _ok(_listening_payload(att, mp3))
    return await _guard('listening_new', run)


_MASTER_ID = re.compile(r'^master_[a-z0-9_]{3,80}$')


async def listening_cloud_api(request):
    async def run():
        uid = _uid(request)
        level = _clean_level(request.query.get('level'), _student(uid)['level'])
        from commands import listening as cmd
        support, bank = language.language_context()['support'], cmd._support()
        await asyncio.to_thread(learner.assign_listening_support, bank)
        await asyncio.to_thread(community_library.offer_existing_listening)
        ids = await asyncio.to_thread(learner.listening_cloud_ids, bank)
        return _ok({'level': level, 'locale': support, 'exclude': ids})
    return await _guard('listening_cloud', run)


async def listening_import_api(request):
    async def run():
        uid = _uid(request)
        data = await _json_body(request, _MAX_AUDIO_BODY + 256 * 1024)
        level = _clean_level(data.get('level'), _student(uid)['level'])
        master = data.get('master') if isinstance(data.get('master'), dict) else {}
        mid = str(master.get('master_lesson_id') or '')
        if not _MASTER_ID.match(mid):
            raise _UserError('invalid', _t('pw.no_data'), 400)
        audio = data.get('audio') if isinstance(data.get('audio'), dict) else {}
        raw = b''
        if audio.get('data'):
            try:
                raw = base64.b64decode(str(audio['data']), validate=True)
            except (binascii.Error, ValueError):
                raw = b''
        try:
            duration = float(audio.get('duration_ms') or 0) / 1000.0 or None
        except (TypeError, ValueError):
            duration = None
        voice = audio.get('voice') if isinstance(audio.get('voice'), str) else ''
        from commands import listening as cmd
        async with _lock('listening_new'):
            try:
                attempt_id, lesson_id, mp3, had_audio, support = await cmd.import_cloud(uid, level, mid, data.get('content'), raw, voice, duration)
            except ValueError:
                raise _UserError('invalid', _t('pw.no_data'), 422)
            except cmd.ListeningError as exc:
                raise _UserError('generate_failed', str(exc), 502)
        await asyncio.to_thread(community_library.record_listening_download, lesson_id, mid, support.split('@')[0], level, str(master.get('title') or ''),
                                str(audio.get('audio_id') or '') if had_audio else '')
        learner.start_listening_attempt(attempt_id)
        att = learner.get_listening_attempt(attempt_id)
        return _ok(dict(_listening_payload(att, mp3), source='community', master_lesson_id=mid))
    return await _guard('listening_import', run)


async def listening_answer_api(request):
    async def run():
        uid = _uid(request)
        data = await _json_body(request, _MAX_TEXT_BODY)
        try:
            attempt_id = int(data.get('attempt_id'))
        except (TypeError, ValueError):
            raise _UserError('bad_attempt', _t('pw.invalid'))
        answer = str(data.get('answer') or '').strip().upper()[:1]
        att = learner.get_listening_attempt(attempt_id)
        if not att or int(att['chat_id']) != uid:
            raise _UserError('not_found', _t('pw.missing'), 404)
        if att['status'] == 'completed':
            raise _UserError('finished', _t('pw.finished'), 409)
        idx = int(att.get('current_index') or 0)
        if data.get('index') is not None and int(data.get('index')) != idx:
            raise _UserError('out_of_sync', _t('pw.moved'), 409)
        q = att['questions'][idx] if idx < len(att['questions']) else None
        if not q or answer not in ('A', 'B', 'C', 'D'):
            raise _UserError('bad_answer', _t('pw.invalid'))
        correct = answer == q['answer']
        res = learner.record_listening_answer(attempt_id, answer, correct)
        out = {'correct': correct, 'right': q['answer'], 'explanation': q.get('explanation') or '', 'completed': bool(res['completed']),
               'score': round(res['score']), 'correct_count': res['correct_count'], 'next_index': res['current_index']}
        if res['completed']:
            learner.update_listening_score(uid, res['score'])
            learner.add_session(uid, 'listening', res['score'], f"{att['title']} — {res['score']:.0f}%")
            out['transcript'] = att.get('transcript') or ''
            out['vocabulary'] = att.get('vocabulary') or []
            out['stats'] = _skill_stats(uid, 'listening')
        return _ok(out)
    return await _guard('listening_answer', run)


async def listening_history_api(request):
    async def run():
        uid = _uid(request)
        return _ok({'stats': await asyncio.to_thread(_skill_stats, uid, 'listening')})
    return await _guard('listening_history', run)


WRITE_MODES = ('paragraph', 'email', 'opinion', 'story', 'practical')


def _writing_payload(attempt_id, ch, mode, level):
    lo, hi = WRITE_TARGET[level]
    return {'attempt_id': attempt_id, 'mode': mode, 'mode_label': _t('wr.m_' + mode), 'level': level, 'target': {'min': lo, 'max': hi},
            'challenge': {'id': ch.get('id'), 'title': ch.get('title') or '', 'prompt_en': ch.get('prompt_en') or '', 'prompt_vi': ch.get('prompt_vi') or '',
                          'requirements': _ch_list(ch, 'requirements', 6, 200), 'vocabulary': _ch_list(ch, 'vocabulary', 8, 60),
                          'grammar_focus': ch.get('grammar_focus') or ''}}


async def writing_new_api(request):
    async def run():
        uid = _uid(request)
        data = await _json_body(request, _MAX_TEXT_BODY)
        mode = str(data.get('mode') or 'paragraph')
        if mode not in WRITE_MODES:
            mode = 'paragraph'
        from commands import writing as cmd
        async with _lock('writing_new'):
            ch = await cmd._new_challenge(uid, mode)
            attempt_id = learner.start_writing_attempt(uid, ch)
        level = _clean_level(ch.get('level'), _student(uid)['level'])
        await asyncio.to_thread(community_library.offer_practice, 'writing', ch, level)
        return _ok(_writing_payload(attempt_id, ch, mode, level))
    return await _guard('writing_new', run)


def _writing_prompt(student, attempt, submission, prev):
    lo, hi = WRITE_TARGET[student['level']]
    revise = ''
    if prev:
        revise = ('\nThis is a REVISION. The learner\'s previous version scored %s/10. Reward real improvements, and say in "improvements" what is still weak.\n' % prev)
    ctx = language.language_context(student)
    S = 'simple Spanish' if language.support_is_target(ctx) else ctx['support_name_en']
    return f'''You are an expert Spanish writing coach for {language.learner_phrase(ctx)}.
Level: {student['level']}
Goal: {language.goal_en(student)}
Task: {attempt['prompt_en']}
Usual length for this level: {lo}-{hi} words (a guide, not a rule).
{revise}
Learner submission:
{submission}

Evaluate the writing fairly for the stated level. Do not rewrite the entire text unless needed for correction. Return exactly one JSON object with:
corrected: minimally corrected version preserving the learner's meaning
natural_version: more natural version, only if useful
grammar_feedback: concise explanation in {S} of meaningful grammar issues
vocabulary_feedback: concise feedback in {S} on word choice and useful alternatives
structure_feedback: concise feedback in {S} on organization, cohesion and paragraph structure
style_feedback: concise feedback in {S} on tone/register appropriate to the task
spelling_feedback: concise feedback in {S} on spelling/punctuation
strengths: concise description in {S} of 2-3 strengths
improvements: concise description in {S} of 2-3 priorities
model_answer: a strong example appropriate to the learner level, not excessively advanced
next_task: one short targeted retry task based on the learner's weaknesses
score_10: overall score from 0 to 10
criteria: object with numeric 0-10 values for task (does it answer the task and requirements), grammar, vocabulary, structure (organisation and linking), spelling (spelling and punctuation)
errors: array (max 6) of the most useful corrections, each {{"wrong": exact words from the submission, "right": corrected words, "type": one of grammar|vocabulary|spelling|punctuation|word_order|style, "why": one short sentence in {S}}}. [] if none.
cefr_estimate: cautious CEFR estimate (A1-C2) of this text

Be specific. Do not invent errors. Keep Spanish examples in Spanish and explanations in {S}. Judge whether the text reaches the goal of the task. Do not lower the score because it is short: a correct one-line greeting that does what the task asks can score 9 or 10. Accept every natural regional choice.

{language.prompt_block(student, ctx, areas=('grammar', 'vocabulary'), limit=4)}'''


async def writing_submit_api(request):
    async def run():
        uid = _uid(request)
        data = await _json_body(request, _MAX_TEXT_BODY)
        text = str(data.get('text') or '').strip()
        if not _WORD.search(text):
            raise _UserError('too_short', _t('pw.too_short'))
        if len(text) > 12000:
            raise _UserError('too_long', _t('pw.too_long'))
        try:
            attempt_id = int(data.get('attempt_id'))
        except (TypeError, ValueError):
            raise _UserError('bad_attempt', _t('pw.invalid'))
        attempt = learner.get_writing_attempt(attempt_id)
        if not attempt or int(attempt['chat_id']) != uid:
            raise _UserError('not_found', _t('pw.missing'), 404)
        student = _student(uid)
        prev = None
        if attempt['status'] == 'completed':
            prev = attempt.get('score')
            ch = learner.get_writing_challenge(attempt.get('challenge_id')) if attempt.get('challenge_id') else None
            attempt_id = learner.start_writing_attempt(uid, ch or {'id': attempt.get('challenge_id'), 'level': attempt.get('level'), 'mode': attempt.get('mode'),
                                                                       'title': attempt.get('title'), 'prompt_en': attempt.get('prompt_en')})
            attempt = learner.get_writing_attempt(attempt_id)
        if prev is None and attempt.get('challenge_id'):
            before = _rows("SELECT score FROM writing_attempts WHERE chat_id=? AND challenge_id=? AND status='completed' AND score IS NOT NULL AND id<>? ORDER BY id DESC LIMIT 1",
                           (uid, attempt['challenge_id'], attempt_id))
            prev = before[0]['score'] if before else None
        from system import ai
        result = await asyncio.to_thread(ai.generate_json, _writing_prompt(student, attempt, text, prev), 90, 'newest')
        if not isinstance(result, dict):
            raise RuntimeError('invalid writing feedback')
        saved = learner.save_writing_feedback(attempt_id, text, result)
        score = float(saved.get('score') or 0)
        learner.update_writing_score(uid, score)
        errors = [e for e in (result.get('errors') or [])[:6] if isinstance(e, dict) and e.get('wrong')]
        try:
            if errors:
                for e in errors:
                    learner.add_mistake(uid, 'writing_' + (str(e.get('type') or 'grammar')[:20] or 'grammar'), str(e['wrong'])[:200], str(e.get('right') or '')[:200], str(e.get('why') or '')[:240])
            else:
                for cat, key in (('grammar', 'grammar_feedback'), ('vocabulary', 'vocabulary_feedback'), ('structure', 'structure_feedback'),
                                 ('style', 'style_feedback'), ('spelling', 'spelling_feedback')):
                    if str(result.get(key) or '').strip():
                        learner.add_mistake(uid, 'writing_' + cat, text, result.get('corrected', ''), result.get(key, ''))
        except Exception as exc:
            config.logger.debug('[Practice] add_mistake skipped: %s', exc)
        out = {
            'attempt_id': attempt_id, 'score': round(score, 1), 'previous': prev, 'words': len(_WORD.findall(text)),
            'cefr': str(result.get('cefr_estimate') or '')[:3],
            'criteria': _scores(result.get('criteria'), ('task', 'grammar', 'vocabulary', 'structure', 'spelling')),
            'corrected': saved.get('corrected', ''), 'natural': saved.get('natural_version', ''), 'model_answer': saved.get('model_answer', ''),
            'feedback': {k: saved.get(k + '_feedback', '') for k in ('grammar', 'vocabulary', 'structure', 'style', 'spelling')},
            'strengths': saved.get('strengths', ''), 'improvements': saved.get('improvements', ''), 'next_task': saved.get('next_task', ''),
            'errors': [{'wrong': str(e.get('wrong') or '')[:200], 'right': str(e.get('right') or '')[:200], 'type': str(e.get('type') or '')[:20], 'why': str(e.get('why') or '')[:240]}
                       for e in (result.get('errors') or [])[:6] if isinstance(e, dict) and e.get('wrong')],
            'stats': _skill_stats(uid, 'writing'),
        }
        return _ok(out)
    return await _guard('writing_submit', run)


_MAX_SETS = 24
_QS_LOCK = threading.Lock()


def _qs_path():
    return config.DATA_DIR / 'practice_state' / 'quiz_sets.json'


def _qs_load():
    try:
        d = json.loads(_qs_path().read_text(encoding='utf-8'))
        sets = d.get('sets') if isinstance(d, dict) else None
        return [x for x in sets if isinstance(x, dict) and isinstance(x.get('questions'), list)] if isinstance(sets, list) else []
    except Exception:
        return []


def _qs_save(sets):
    p = _qs_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name(p.name + '.tmp')
    tmp.write_text(json.dumps({'sets': sets}, ensure_ascii=False), encoding='utf-8')
    os.replace(str(tmp), str(p))


def _qs_create(topic, label, level, questions, base=None):
    now = time.time()
    with _QS_LOCK:
        sets = [x for x in _qs_load() if not (x.get('status') == 'active' and not x.get('picks'))]
        sid = max([int(x.get('id') or 0) for x in sets] + [0]) + 1
        item = {'id': sid, 'base': int(base or sid), 'topic': topic, 'label': label, 'level': level, 'questions': questions, 'picks': [],
                'status': 'active', 'correct': None, 'total': len(questions), 'created': now, 'updated': now, 'finished': None}
        sets.append(item)
        sets.sort(key=lambda x: int(x.get('id') or 0), reverse=True)
        _qs_save(sets[:_MAX_SETS])
    return item


def _qs_get(set_id):
    with _QS_LOCK:
        for x in _qs_load():
            if int(x.get('id') or 0) == int(set_id):
                return x
    return None


def _clean_picks(picks, questions):
    if not isinstance(picks, list):
        return None
    out = []
    for i, p in enumerate(picks[:len(questions)]):
        if p is None:
            out.append(None)
            continue
        try:
            k = int(p)
        except (TypeError, ValueError):
            return None
        if not 0 <= k < len(questions[i].get('options') or []):
            return None
        out.append(k)
    return out


def _qs_update(set_id, picks, finish=False):
    with _QS_LOCK:
        sets = _qs_load()
        for x in sets:
            if int(x.get('id') or 0) != int(set_id):
                continue
            clean = _clean_picks(picks, x['questions'])
            if clean is None:
                raise _UserError('bad_picks', _t('pw.invalid'))
            if x.get('status') == 'done':
                return x, False
            x['picks'], x['updated'] = clean, time.time()
            if finish:
                x['correct'] = sum(1 for p, q in zip(clean, x['questions']) if p == q.get('answer'))
                x['total'] = len(x['questions'])
                x['status'], x['finished'] = 'done', x['updated']
            _qs_save(sets)
            return x, bool(finish)
    raise _UserError('not_found', _t('pw.missing'), 404)


async def quiz_start_api(request):
    async def run():
        uid = _uid(request)
        data = await _json_body(request, _MAX_TEXT_BODY)
        key = str(data.get('topic') or 'mixed')
        if key not in QUIZ_TOPICS:
            key = 'mixed'
        try:
            count = max(5, min(20, int(data.get('count') or 10)))
        except (TypeError, ValueError):
            count = 10
        student = _student(uid)
        level = student['level']
        bank = language.bank_key(key)
        from commands import quiz as cmd
        from system import ai
        async with _lock('quiz_start'):
            if learner.quiz_bank_stats(level, bank)['fresh'] < count:
                try:
                    batch = await asyncio.to_thread(ai.generate_json, cmd._question_prompt(level, QUIZ_TOPICS[key], cmd._BATCH_SIZE), 120)
                    normalized = cmd._normalize_batch(batch)
                    learner.save_quiz_batch(level, bank, normalized)
                    await asyncio.to_thread(community_library.offer_practice, 'quiz', {'title': f'{key.capitalize()} quiz', 'topic': key, 'questions': normalized}, level)
                except Exception as exc:
                    if learner.quiz_bank_count(level, bank) < 5:
                        raise
                    config.logger.warning('[Practice] quiz refill skipped: %s', str(exc)[:200])
            used, questions = [], []
            for _ in range(count):
                q = learner.get_quiz_question(level, bank, used)
                if not q:
                    break
                used.append(int(q['id']))
                questions.append({'id': q['id'], 'question': q['question'], 'options': q['options'], 'answer': int(q['answer']), 'explanation': q.get('explanation') or ''})
        if len(questions) < 5:
            raise _UserError('empty_bank', _t('pw.empty_bank'), 502)
        item = await asyncio.to_thread(_qs_create, key, QUIZ_LABELS[key], level, questions)
        return _ok({'set_id': item['id'], 'topic': key, 'label': _quiz_label(key, ''), 'level': level, 'questions': questions, 'picks': [], 'index': 0})
    return await _guard('quiz_start', run)


async def quiz_progress_api(request):
    async def run():
        _uid(request)
        data = await _json_body(request, _MAX_TEXT_BODY)
        try:
            sid = int(data.get('set_id'))
        except (TypeError, ValueError):
            raise _UserError('bad_set', _t('pw.invalid'))
        await asyncio.to_thread(_qs_update, sid, data.get('picks'))
        return _ok()
    return await _guard('quiz_progress', run)


async def quiz_finish_api(request):
    async def run():
        uid = _uid(request)
        data = await _json_body(request, _MAX_TEXT_BODY)
        key = str(data.get('topic') or 'mixed')
        if key not in QUIZ_TOPICS:
            key = 'mixed'
        item, first = None, True
        if data.get('set_id') is not None:
            try:
                sid = int(data.get('set_id'))
            except (TypeError, ValueError):
                raise _UserError('bad_set', _t('pw.invalid'))
            item, first = await asyncio.to_thread(_qs_update, sid, data.get('picks') if data.get('picks') is not None else (_qs_get(sid) or {}).get('picks'), True)
            key = item.get('topic') if item.get('topic') in QUIZ_TOPICS else key
            total, right = int(item['total']), int(item['correct'] or 0)
        else:
            try:
                total = max(1, min(40, int(data.get('total'))))
                right = max(0, min(total, int(data.get('correct'))))
            except (TypeError, ValueError):
                raise _UserError('bad_result', _t('pw.invalid'))
        pct = right / total * 100
        if first:
            learner.add_session(uid, 'quiz', pct, f'{QUIZ_LABELS[key]} — {right}/{total}')
        return _ok({'score': round(pct), 'correct': right, 'total': total, 'stats': _skill_stats(uid, 'quiz')})
    return await _guard('quiz_finish', run)


_LIB_LIMIT = 24
_SKILLS = ('speaking', 'listening', 'writing', 'quiz')


def _brief(text, n):
    t = re.sub(r'\s+', ' ', str(text or '')).strip()
    return t if len(t) <= n else t[:n - 1].rstrip() + '…'


def _lib_speaking(uid):
    rows = _rows("""SELECT s.id AS session_id, s.challenge_id, s.mode, s.title, s.started_at, c.level, c.prompt_en, c.prompt_vi,
            (SELECT COUNT(*) FROM speaking_turns t WHERE t.chat_id=s.chat_id AND t.challenge_id=s.challenge_id) AS turns,
            (SELECT MAX(t.score) FROM speaking_turns t WHERE t.chat_id=s.chat_id AND t.challenge_id=s.challenge_id) AS best,
            (SELECT MAX(t.created_at) FROM speaking_turns t WHERE t.chat_id=s.chat_id AND t.challenge_id=s.challenge_id) AS last_turn
        FROM speaking_sessions s JOIN speaking_challenges c ON c.id=s.challenge_id
        WHERE s.chat_id=? AND s.id IN (SELECT MAX(id) FROM speaking_sessions WHERE chat_id=? AND challenge_id IS NOT NULL AND mode IN ('free','picture') GROUP BY challenge_id)
        ORDER BY s.id DESC LIMIT ?""", (uid, uid, _LIB_LIMIT))
    items = []
    for r in rows:
        pic = r['mode'] == 'picture'
        turns = int(r['turns'] or 0)
        title = _t('sp.picture') if pic else (r['title'] or _t('sp.item'))
        sub = _brief(_scene_text(*_scene_for(r))[0] if pic else (r['prompt_vi'] or r['prompt_en']), 90)
        items.append({'skill': 'speaking', 'id': r['challenge_id'], 'review_id': r['challenge_id'] if turns else None, 'kind': 'picture' if pic else 'task',
                      'title': title, 'sub': sub, 'level': r['level'] or '', 'state': 'done' if turns else 'new', 'score': round(float(r['best']), 1) if r['best'] is not None else None,
                      'unit': '/10', 'tries': turns, 'at': r['last_turn'] or r['started_at'], 'progress': None})
    return items


def _lib_listening(uid):
    rows = _rows("""SELECT a.id, a.lesson_id, a.title, a.topic, a.level, a.status, a.current_index, a.created_at, a.completed_at, a.questions_json,
            (SELECT MAX(b.score) FROM listening_attempts b WHERE b.chat_id=a.chat_id AND b.lesson_id=a.lesson_id AND b.status='completed') AS best,
            (SELECT COUNT(*) FROM listening_attempts b WHERE b.chat_id=a.chat_id AND b.lesson_id=a.lesson_id AND b.status='completed') AS tries,
            (SELECT MAX(b.id) FROM listening_attempts b WHERE b.chat_id=a.chat_id AND b.lesson_id=a.lesson_id AND b.status='completed') AS done_id
        FROM listening_attempts a
        WHERE a.chat_id=? AND a.id IN (SELECT MAX(id) FROM listening_attempts WHERE chat_id=? GROUP BY COALESCE(lesson_id, -id))
        ORDER BY a.id DESC LIMIT ?""", (uid, uid, _LIB_LIMIT))
    items = []
    for r in rows:
        n = len(_loads(r['questions_json'], []))
        done = r['status'] == 'completed' or (r['done_id'] is not None and int(r['current_index'] or 0) == 0)
        items.append({'skill': 'listening', 'id': r['id'], 'review_id': r['done_id'], 'kind': 'listening', 'title': r['title'] or _t('pw.item_listening'), 'sub': _brief(r['topic'], 90),
                      'level': r['level'] or '', 'state': 'done' if done else 'doing', 'score': round(float(r['best'])) if r['best'] is not None else None, 'unit': '%',
                      'tries': int(r['tries'] or 0), 'at': (r['completed_at'] if done else None) or r['created_at'],
                      'progress': None if done else {'i': int(r['current_index'] or 0), 'n': n}})
    return items


def _lib_writing(uid):
    rows = _rows("""SELECT a.id, a.challenge_id, a.mode, a.level, a.title, a.prompt_en, a.status, a.created_at, a.submitted_at,
            (SELECT MAX(b.score) FROM writing_attempts b WHERE b.chat_id=a.chat_id AND b.challenge_id IS a.challenge_id AND b.status='completed') AS best,
            (SELECT COUNT(*) FROM writing_attempts b WHERE b.chat_id=a.chat_id AND b.challenge_id IS a.challenge_id AND b.status='completed') AS tries,
            (SELECT MAX(b.id) FROM writing_attempts b WHERE b.chat_id=a.chat_id AND b.challenge_id IS a.challenge_id AND b.status='completed') AS done_id
        FROM writing_attempts a
        WHERE a.chat_id=? AND a.id IN (SELECT MAX(id) FROM writing_attempts WHERE chat_id=? GROUP BY COALESCE(challenge_id, -id))
        ORDER BY a.id DESC LIMIT ?""", (uid, uid, _LIB_LIMIT))
    items = []
    for r in rows:
        done = r['status'] == 'completed' or r['done_id'] is not None
        mode = r['mode'] if r['mode'] in WRITE_MODES else 'paragraph'
        items.append({'skill': 'writing', 'id': r['id'], 'review_id': r['done_id'], 'kind': mode, 'title': r['title'] or _t('wr.item'), 'sub': _t('wr.m_' + mode) + ' · ' + _brief(r['prompt_en'], 80),
                      'level': r['level'] or '', 'state': 'done' if done else 'doing', 'score': round(float(r['best']), 1) if r['best'] is not None else None, 'unit': '/10',
                      'tries': int(r['tries'] or 0), 'at': (r['submitted_at'] if done else None) or r['created_at'], 'progress': None,
                      'draft_key': ('c%d' % r['challenge_id']) if r['challenge_id'] else ('a%d' % r['id'])})
    return items


def _lib_quiz(uid):
    sets = _qs_load()
    groups = {}
    for x in sets:
        groups.setdefault(int(x.get('base') or x.get('id') or 0), []).append(x)
    items = []
    for grp in groups.values():
        grp.sort(key=lambda x: int(x.get('id') or 0), reverse=True)
        last = grp[0]
        done = [x for x in grp if x.get('status') == 'done']
        n = len(last['questions'])
        finished = last.get('status') == 'done' or (bool(done) and not any(p is not None for p in last.get('picks') or []))
        scores = [round(int(x.get('correct') or 0) / max(1, int(x.get('total') or n)) * 100) for x in done]
        items.append({'skill': 'quiz', 'id': last['id'], 'review_id': done[0]['id'] if done else None, 'kind': last.get('topic') or 'mixed',
                      'title': _quiz_label(last.get('topic'), last.get('label')), 'sub': '%s · “%s”' % (_t('qz.n_q', n=n), _brief((last['questions'][0] or {}).get('question') if n else '', 46)), 'level': last.get('level') or '', 'state': 'done' if finished else 'doing',
                      'score': max(scores) if scores else None, 'unit': '%', 'tries': len(done), 'at': last.get('finished') or last.get('updated') or last.get('created'),
                      'progress': None if finished else {'i': len([p for p in last.get('picks') or [] if p is not None]), 'n': n}})
    items.sort(key=lambda it: it['id'], reverse=True)
    return items[:_LIB_LIMIT]


_LIBRARIES = {'speaking': _lib_speaking, 'listening': _lib_listening, 'writing': _lib_writing, 'quiz': _lib_quiz}


def _skill_arg(raw):
    sk = str(raw or '').lower()
    if sk not in _SKILLS:
        raise _UserError('bad_skill', _t('pw.invalid'))
    return sk


def _int_arg(raw, message=None):
    try:
        return int(raw)
    except (TypeError, ValueError):
        raise _UserError('bad_id', message or _t('pw.invalid'))


async def library_api(request):
    async def run():
        uid = _uid(request)
        sk = _skill_arg(request.query.get('skill'))
        return _ok({'skill': sk, 'items': await asyncio.to_thread(_LIBRARIES[sk], uid)})
    return await _guard('library', run)


async def open_api(request):
    async def run():
        uid = _uid(request)
        data = await _json_body(request, _MAX_TEXT_BODY)
        sk = _skill_arg(data.get('skill'))
        ident = _int_arg(data.get('id'))
        redo = str(data.get('mode') or '') == 'redo'
        level = _student(uid)['level']
        resumed = False
        if sk == 'speaking':
            ch = await asyncio.to_thread(learner.get_speaking_challenge, ident)
            if not ch:
                raise _UserError('not_found', _t('pw.missing'), 404)
            async with _lock('speaking_new'):
                out = await _speaking_open(uid, ch, level)
        elif sk == 'listening':
            att = await asyncio.to_thread(learner.get_listening_attempt, ident)
            if not att or int(att['chat_id']) != uid:
                raise _UserError('not_found', _t('pw.missing'), 404)
            lesson = await asyncio.to_thread(learner.get_listening_lesson, att['lesson_id']) if att.get('lesson_id') else None
            if not lesson:
                raise _UserError('not_found', _t('pw.no_data'), 404)
            from commands import listening as cmd
            resume = not redo and att['status'] in ('ready', 'active')
            async with _lock('listening_new'):
                try:
                    if resume:
                        mp3 = await cmd._ensure_lesson_audio(lesson)
                    else:
                        attempt_id, _title, _p, _s, mp3 = await cmd._attempt_from_lesson(uid, lesson)
                        att = await asyncio.to_thread(learner.get_listening_attempt, attempt_id)
                except cmd.ListeningError as exc:
                    raise _UserError('generate_failed', str(exc), 502)
            if att['status'] == 'ready' or not resume:
                await asyncio.to_thread(learner.start_listening_attempt, att['id'])
                att = await asyncio.to_thread(learner.get_listening_attempt, att['id'])
            out = _listening_payload(att, mp3, resume=resume)
            resumed = resume
        elif sk == 'writing':
            att = await asyncio.to_thread(learner.get_writing_attempt, ident)
            if not att or int(att['chat_id']) != uid:
                raise _UserError('not_found', _t('pw.missing'), 404)
            ch = (await asyncio.to_thread(learner.get_writing_challenge, att['challenge_id'])) if att.get('challenge_id') else None
            ch = ch or {'id': None, 'level': att.get('level'), 'mode': att.get('mode'), 'title': att.get('title'), 'prompt_en': att.get('prompt_en')}
            resume = not redo and att['status'] == 'started'
            attempt_id = att['id'] if resume else await asyncio.to_thread(learner.start_writing_attempt, uid, ch)
            mode = att['mode'] if att.get('mode') in WRITE_MODES else 'paragraph'
            out = _writing_payload(attempt_id, ch, mode, _clean_level(att.get('level'), level))
            resumed = resume
        else:
            item = await asyncio.to_thread(_qs_get, ident)
            if not item:
                raise _UserError('not_found', _t('pw.missing'), 404)
            if redo or item.get('status') == 'done':
                item = await asyncio.to_thread(_qs_create, item['topic'], item['label'], item['level'], item['questions'], item.get('base'))
                resume = False
            else:
                resume = True
            picks = [p for p in item.get('picks') or []]
            out = {'set_id': item['id'], 'topic': item['topic'], 'label': _quiz_label(item['topic'], item['label']), 'level': item['level'], 'questions': item['questions'],
                   'picks': picks, 'index': min(len(picks), len(item['questions']) - 1)}
            resumed = resume
        out['resumed'] = bool(resumed)
        return _ok(out)
    return await _guard('open', run)


def _review_speaking(uid, ident):
    ch = learner.get_speaking_challenge(ident)
    if not ch:
        raise _UserError('not_found', _t('pw.missing'), 404)
    turns = _rows("""SELECT id, transcript, corrected, natural_version, grammar_feedback, vocabulary_feedback, pronunciation_feedback, fluency_feedback,
            encouragement, retry_sentence, score, created_at FROM speaking_turns WHERE chat_id=? AND challenge_id=? ORDER BY id DESC LIMIT 10""", (uid, ident))
    if not turns:
        raise _UserError('no_result', _t('pw.no_turns'), 404)
    pic = str(ch.get('mode') or '') == 'picture'
    out = {'kind': 'picture' if pic else 'task', 'level': ch.get('level') or '', 'challenge': _challenge_dict(ch),
           'turns': [{'id': t['id'], 'at': t['created_at'], 'score': round(float(t['score']), 1) if t['score'] is not None else None, 'transcript': t['transcript'] or '',
                      'corrected': t['corrected'] or '', 'natural': t['natural_version'] or '', 'retry_sentence': t['retry_sentence'] or '', 'encouragement': t['encouragement'] or '',
                      'feedback': {'grammar': t['grammar_feedback'] or '', 'vocabulary': t['vocabulary_feedback'] or '', 'pronunciation': t['pronunciation_feedback'] or '', 'fluency': t['fluency_feedback'] or ''}}
                     for t in turns]}
    if pic:
        scene_en, scene_vi, vocab = _scene_for(ch)
        scene_vi, vocab = _scene_text(scene_en, scene_vi, vocab)
        data = _image_load(ch.get('id'))
        out.update({'challenge': dict(out['challenge'], title=_t('sp.picture'), prompt_vi=_t('sp.pic_prompt')), 'scene_vi': scene_vi,
                    'vocab': [{'word': w, 'meaning': m} for w, m in vocab],
                    'image_data': base64.b64encode(data).decode('ascii') if data else '', 'image_mime': _image_mime(data) if data else ''})
    return out


def _review_listening(uid, ident):
    att = learner.get_listening_attempt(ident)
    if not att or int(att['chat_id']) != uid:
        raise _UserError('not_found', _t('pw.missing'), 404)
    if att['status'] != 'completed':
        raise _UserError('no_result', _t('pw.unfinished'), 404)
    picked = {a.get('index'): a for a in att.get('answers') or [] if isinstance(a, dict)}
    items = []
    for i, q in enumerate(att['questions']):
        a = picked.get(i) or {}
        items.append({'question': q.get('question', ''), 'options': list(q.get('options') or []), 'picked': a.get('answer'), 'right': q.get('answer'),
                      'correct': bool(a.get('correct')), 'explanation': q.get('explanation') or ''})
    return {'title': att['title'], 'topic': att.get('topic') or '', 'situation': att.get('situation') or '', 'level': att['level'], 'score': round(float(att.get('score') or 0)),
            'correct_count': int(att.get('correct_count') or 0), 'at': att.get('completed_at'), 'transcript': att.get('transcript') or '',
            'vocabulary': att.get('vocabulary') or [], 'items': items}


def _review_writing(uid, ident):
    att = learner.get_writing_attempt(ident)
    if not att or int(att['chat_id']) != uid:
        raise _UserError('not_found', _t('pw.missing'), 404)
    if att['status'] != 'completed':
        raise _UserError('no_result', _t('pw.ungraded'), 404)
    ch = learner.get_writing_challenge(att['challenge_id']) if att.get('challenge_id') else None
    mode = att['mode'] if att.get('mode') in WRITE_MODES else 'paragraph'
    history = _rows("SELECT score, submitted_at FROM writing_attempts WHERE chat_id=? AND challenge_id IS ? AND status='completed' ORDER BY id DESC LIMIT 8", (uid, att.get('challenge_id')))
    text = att.get('submission') or ''
    before = _rows("SELECT score FROM writing_attempts WHERE chat_id=? AND challenge_id IS ? AND status='completed' AND score IS NOT NULL AND id<? ORDER BY id DESC LIMIT 1",
                   (uid, att.get('challenge_id'), ident))
    level = _clean_level(att.get('level'), 'B1')
    return {'title': att['title'], 'mode': mode, 'mode_label': _t('wr.m_' + mode), 'level': att['level'], 'prompt_en': att['prompt_en'], 'prompt_vi': (ch or {}).get('prompt_vi') or '',
            'target': dict(zip(('min', 'max'), WRITE_TARGET[level])), 'previous': round(float(before[0]['score']), 1) if before else None,
            'text': text, 'words': len(_WORD.findall(text)), 'score': round(float(att.get('score') or 0), 1), 'at': att.get('submitted_at'),
            'corrected': att.get('corrected') or '', 'natural': att.get('natural_version') or '', 'model_answer': att.get('model_answer') or '',
            'feedback': {k: att.get(k + '_feedback') or '' for k in ('grammar', 'vocabulary', 'structure', 'style', 'spelling')},
            'strengths': att.get('strengths') or '', 'improvements': att.get('improvements') or '', 'next_task': att.get('next_task') or '',
            'history': [{'score': round(float(h['score']), 1), 'at': h['submitted_at']} for h in history if h['score'] is not None]}


def _review_quiz(uid, ident):
    item = _qs_get(ident)
    if not item:
        raise _UserError('not_found', _t('pw.missing'), 404)
    if item.get('status') != 'done':
        raise _UserError('no_result', _t('pw.unfinished'), 404)
    picks = item.get('picks') or []
    total = int(item.get('total') or len(item['questions']))
    right = int(item.get('correct') or 0)
    return {'label': _quiz_label(item.get('topic'), item.get('label')), 'level': item.get('level') or '', 'topic': item.get('topic') or 'mixed', 'total': total, 'correct': right,
            'score': round(right / max(1, total) * 100), 'at': item.get('finished'),
            'questions': [{'question': q.get('question', ''), 'options': q.get('options') or [], 'answer': q.get('answer'), 'explanation': q.get('explanation') or '',
                           'pick': picks[i] if i < len(picks) else None} for i, q in enumerate(item['questions'])]}


_REVIEWS = {'speaking': _review_speaking, 'listening': _review_listening, 'writing': _review_writing, 'quiz': _review_quiz}


async def review_api(request):
    async def run():
        uid = _uid(request)
        sk = _skill_arg(request.query.get('skill'))
        ident = _int_arg(request.query.get('id'))
        out = await asyncio.to_thread(_REVIEWS[sk], uid, ident)
        return _ok(dict(out, skill=sk))
    return await _guard('review', run)


def add_routes(app):
    app.router.add_get('/api/practice/overview', overview_api)
    app.router.add_post('/api/practice/tts', tts_api)
    app.router.add_post('/api/practice/speaking/new', speaking_new_api)
    app.router.add_post('/api/practice/speaking/evaluate', speaking_evaluate_api)
    app.router.add_post('/api/practice/listening/new', listening_new_api)
    app.router.add_get('/api/practice/listening/cloud', listening_cloud_api)
    app.router.add_post('/api/practice/listening/import', listening_import_api)
    app.router.add_post('/api/practice/listening/answer', listening_answer_api)
    app.router.add_get('/api/practice/listening/history', listening_history_api)
    app.router.add_post('/api/practice/writing/new', writing_new_api)
    app.router.add_post('/api/practice/writing/submit', writing_submit_api)
    app.router.add_post('/api/practice/quiz/start', quiz_start_api)
    app.router.add_post('/api/practice/quiz/progress', quiz_progress_api)
    app.router.add_post('/api/practice/quiz/finish', quiz_finish_api)
    app.router.add_get('/api/practice/library', library_api)
    app.router.add_post('/api/practice/open', open_api)
    app.router.add_get('/api/practice/review', review_api)
