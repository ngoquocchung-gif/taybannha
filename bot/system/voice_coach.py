from system import i18n, lesson_audio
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


def _g(v):
    return ' '.join(str(v or '').split())


def _dot(t):
    t = _g(t)
    return t + '.' if t and t[-1] not in '.!?…:' else t


def _hash(s):
    h = 2166136261
    for ch in str(s or ''):
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return h


def _pick(arr, seed, salt=''):
    return arr[_hash(f'{seed}|{salt}') % len(arr)] if arr else ''


def _mode_line(m, seed):
    if m == 'immersion':
        return _pick(['Cố gắng nghĩ thẳng bằng tiếng Anh, đừng dịch từng câu trong đầu.',
                      'Nếu quên từ, hãy diễn đạt vòng bằng tiếng Anh thay vì dừng lại.',
                      'Hãy nói liền mạch như đang trò chuyện thật, chấp nhận vài lỗi nhỏ.'], seed, 'm')
    if m == 'balanced':
        return _pick(['Ưu tiên nói bằng tiếng Anh; bí ý thì nói những gì bạn chắc trước rồi thêm dần.',
                      'Đừng chờ câu hoàn hảo, nói ra trước rồi tự sửa lại cho tự nhiên hơn.',
                      'Hãy cố gắng nói cả câu, nếu vấp thì nói lại từ đầu cụm từ đó.'], seed, 'm')
    return _pick(['Lần đầu cứ nói chậm và rõ từng cụm, sai cũng không sao.',
                  'Hãy tách câu thành từng cụm ngắn, nói chắc từng cụm rồi mới ghép lại.',
                  'Nghe mẫu một lần, nhẩm theo khẽ, rồi mới nói to cả câu.'], seed, 'm')


def lesson_guide_parts(data, student):
    data = data if isinstance(data, dict) else {}
    ai = data.get('study_guide_vi')
    if isinstance(ai, dict) and (_g(ai.get('hook')) or _g(ai.get('speaking_coach'))):
        return {'hook': _g(ai.get('hook')), 'coach': _g(ai.get('speaking_coach')), 'challenge': _g(ai.get('challenge'))}
    if lesson_audio.narration(data)['code'] != 'vi':
        speaking = data.get('speaking_prompt')
        instruction = _g(speaking.get('instruction_vi')) if isinstance(speaking, dict) else ''
        return {'hook': '', 'coach': _dot(instruction) if instruction else '', 'challenge': ''}
    m = _mode(student)
    title = _g(data.get('title')) or 'bài học này'
    place = _g(data.get('place')) or _g(data.get('situation')) or title
    vocab = [v for v in (data.get('vocabulary') or []) if isinstance(v, dict) and _g(v.get('word'))]
    words = [_g(v.get('word')) for v in vocab]
    lines = []
    for sit in data.get('situations') or []:
        if isinstance(sit, dict):
            for t in sit.get('dialogue') or []:
                if isinstance(t, dict) and _g(t.get('text')):
                    lines.append((_g(t.get('speaker')), _g(t.get('text'))))
    if not lines:
        for t in data.get('dialogue') or []:
            if isinstance(t, dict) and _g(t.get('text')):
                lines.append((_g(t.get('speaker')), _g(t.get('text'))))
    speakers = []
    for sp, _ in lines:
        if sp and sp not in speakers:
            speakers.append(sp)
    good = [t for _, t in lines if 12 <= len(t) <= 95]
    w0 = words[0].lower() if words else ''
    key_line = next((t for t in good if w0 and w0 in t.lower()), None) or (good[1] if len(good) > 1 else (good[0] if good else (lines[0][1] if lines else '')))
    grammar = data.get('grammar_point') if isinstance(data.get('grammar_point'), dict) else {}
    g_title = _g(grammar.get('title'))
    g_ex = _g((grammar.get('examples') or [''])[0]) if isinstance(grammar.get('examples'), list) else ''
    g_mistake = _g(grammar.get('common_mistake'))
    pron = data.get('pronunciation') if isinstance(data.get('pronunciation'), dict) else {}
    p_target, p_tip = _g(pron.get('target')), _g(pron.get('mouth_tip'))
    p_drill = _g((pron.get('drill_sentences') or [''])[0]) if isinstance(pron.get('drill_sentences'), list) else ''
    speaking = data.get('speaking_prompt') or {}
    p1 = _g(speaking.get('prompt_1')) if isinstance(speaking, dict) else _g(speaking)
    mistakes = [v for v in vocab if _g(v.get('common_mistake'))]
    seed = f"{title}|{place}|{','.join(words[:3])}"
    ml = _mode_line(m, seed)
    me = speakers[1] if len(speakers) > 1 else (speakers[0] if speakers else 'nhân vật chính')
    opts = []
    if len(lines) >= 2:
        opts.append((_pick([f'Hôm nay bạn sẽ vào vai {me} ở {place}.', f'Tưởng tượng bạn đang ở {place} và người cần lên tiếng chính là bạn.'], seed, 'h'),
                     f'Bạn sẽ đóng vai {me}. ' + (f'Câu quan trọng nhất cần nói được là: {_dot(key_line)} ' if key_line else '') + ml,
                     'Đóng vai trọn tình huống một lần mà không nhìn lời thoại.'))
    if mistakes or g_mistake:
        mt = _g(mistakes[0].get('common_mistake')) if mistakes else g_mistake
        opts.append(('Bài này giấu vài cái bẫy quen thuộc với người Việt. Tìm ra bẫy là bạn đã giỏi hơn một nửa.',
                     f'Một lỗi người Việt rất hay mắc trong bài: {_dot(mt)} ' + (f'Hãy nói thật chuẩn câu: {_dot(key_line)} ' if key_line else '') + ml,
                     'Tự đặt 2 câu mới dùng đúng chỗ dễ sai nhất của bài.'))
    if len(lines) >= 3:
        opts.append((f'Hôm nay tai sẽ dẫn đường cho miệng: nghe kỹ hội thoại ở {place} rồi nói đuổi theo từng câu.',
                     'Hãy nghe hội thoại một lần mà không nhìn chữ, rồi nói đuổi theo từng câu, bắt chước cả ngữ điệu. ' + (f'Bắt đầu với câu: {_dot(lines[0][1])} ' if lines else '') + ml,
                     'Nói đè trọn đoạn hội thoại cùng audio mà không bị bỏ lại phía sau.'))
    if len(words) >= 3:
        opts.append((f'Thay vì học thuộc từng từ, hôm nay bạn sẽ biến bài {title} thành một câu chuyện của chính mình.',
                     f'Sau khi đọc hội thoại, hãy kể lại câu chuyện bằng tiếng Anh trong ba, bốn câu, dùng các từ {", ".join(words[:3])}. ' + ml,
                     'Kể lại câu chuyện trong 45 giây, dùng ít nhất 4 từ mới.'))
    if len(words) >= 4:
        opts.append(('Bài này chia thành các hiệp ngắn. Đặt đồng hồ và xem bạn chinh phục nó nhanh đến đâu.',
                     'Hãy tự bấm giờ một phút và trả lời gợi ý' + (f': {_dot(p1)} ' if p1 else ' trong bài. ') + ml,
                     'Trong 1 phút nói được ít nhất 5 câu về chủ đề, dùng 3 từ mới.'))
    if g_title:
        opts.append((f'Cách nhớ lâu nhất là dạy lại cho người khác. Học xong, bạn sẽ giảng lại {g_title} cho một người bạn.',
                     f'Điểm ngữ pháp trọng tâm hôm nay là {_dot(g_title)} ' + (f'Ví dụ: {_dot(g_ex)} ' if g_ex else '') + 'Hãy nói một câu của riêng bạn theo đúng khuôn này. ' + ml,
                     f'Giải thích {g_title} cho một người bạn và đưa 2 ví dụ của riêng bạn.'))
    if p_target:
        opts.append((f'Hôm nay ta sửa miệng trước: âm {p_target} xuất hiện khắp bài {title}.',
                     f'Trọng tâm phát âm của bài là {_dot(p_target)} ' + (f'{_dot(p_tip)} ' if p_tip else '') + (f'Hãy nói câu: {_dot(p_drill or key_line)} ' if (p_drill or key_line) else '') + ml,
                     'Ghi âm cả đoạn hội thoại và nghe lại xem âm trọng tâm đã chuẩn chưa.'))
    if not opts:
        instruction = _g(speaking.get('instruction_vi')) if isinstance(speaking, dict) else ''
        hook = ('Bài học này' if title == 'bài học này' else f'Bài {title}') + ' giúp bạn xử lý một tình huống thật bằng tiếng Anh'
        coach = ' '.join(_dot(x) for x in [instruction, (f'Gợi ý để bắt đầu: {p1}' if p1 else ''), ml] if _g(x))
        return {'hook': _g(hook), 'coach': _g(coach), 'challenge': ''}
    hook, coach, challenge = opts[_hash(seed) % len(opts)]
    return {'hook': _g(hook), 'coach': _g(coach), 'challenge': _g(challenge)}


def roleplay_guidance(scenario, student):
    m = _mode(student)
    key = m if m in ('immersion', 'balanced') else 'support'
    return tr(f'bot.voice_coach.roleplay.{key}', _lang=i18n.support(), scenario=scenario)
