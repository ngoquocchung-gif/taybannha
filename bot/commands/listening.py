import asyncio, html, json, random, re, subprocess, tempfile, wave
from pathlib import Path
from appchat import Router, F
from appchat.filters import Command
from appchat.types import Message, CallbackQuery, BufferedInputFile
from system import ai, config, language, learner, menu, tts
from system.i18n import tr

router = Router()
learner.init_db()

_LEVEL_WORDS = {
    'A1': '60-90', 'A2': '80-110', 'B1': '110-150',
    'B2': '140-190', 'C1': '170-230', 'C2': '200-280'
}

_LISTENING_AUDIO_PROFILE = 'v4-human-expressive-natural-slight-slow'
_LISTENING_SPEED = {
    'A1': 0.90,
    'A2': 0.94,
    'B1': 0.97,
    'B2': 1.00,
    'C1': 1.02,
    'C2': 1.04,
}
_LISTENING_STYLE = {
    'A1': 'warm, patient and encouraging; speak at a natural conversational pace that is only slightly slower than everyday speech; very clear articulation without over-enunciating; gentle natural pauses between phrases; friendly human expression; natural pitch variation, breathing and emotion; never robotic, flat or artificially slow',
    'A2': 'warm, patient and friendly; speak at a natural conversational pace that is slightly slower than everyday speech; clear articulation and clean word endings without stretching words; natural pauses and breathing; expressive human intonation and emotion; never robotic, flat or artificially slow',
    'B1': 'natural, warm and conversational; moderately paced and very intelligible; clear articulation with natural connected speech, pauses, breathing and expressive human intonation; sound like a real person, not a textbook narrator',
    'B2': 'natural, warm and conversational; realistic everyday speaking pace with crisp articulation; expressive human intonation, subtle emotion, breathing and natural pauses; never flat or robotic',
    'C1': 'natural, confident and expressive; authentic conversational pacing; crisp but relaxed articulation; nuanced emotion, rhythm, pitch variation and natural breathing; sound like a real native speaker',
    'C2': 'fully natural and expressive human conversation; authentic native-like pacing and rhythm; nuanced emotion, pitch variation, breathing and subtle pauses; articulate but never over-enunciated or robotic',
}

_SCENARIOS = [
    'a voicemail from a dentist moving an appointment', 'a tour guide at the start of a city walking tour', 'a neighbour asking for help with a parcel',
    'a teacher explaining tomorrow\'s school trip', 'a weather forecast for the weekend', 'a supermarket announcement about special offers',
    'a friend describing a disastrous camping trip', 'a train station announcement about a delay', 'a hotel receptionist explaining breakfast and wifi',
    'a podcast host giving tips for sleeping better', 'a coworker explaining a new office rule', 'a museum audio guide describing one painting',
    'a cooking video explaining a simple recipe', 'a radio advert for a summer music festival', 'a landlord explaining rules of a new flat',
    'a student talking about their first week at university', 'a coach giving instructions before a football match', 'a pharmacist explaining how to take medicine',
    'a story about finding a lost wallet', 'a bus driver giving directions to a tourist', 'a shop assistant explaining a return policy',
    'a news report about a new park opening', 'a vet explaining how to care for a new puppy', 'a librarian explaining how to borrow e-books',
    'a gym trainer explaining a beginner workout', 'a travel blogger describing a night market', 'a doctor\'s receptionist booking a check-up',
    'a manager welcoming a new employee', 'a grandmother telling how she met her husband', 'an airline announcement before take-off',
    'a mechanic explaining what is wrong with a car', 'a phone message from a delivery company', 'a farmer describing a day on the farm',
    'a volunteer explaining a beach clean-up', 'a babysitter receiving instructions from parents', 'a radio interview with a young inventor',
    'a review of a new mobile phone', 'a friend inviting you to a birthday party', 'a cinema recording with show times and prices',
    'a scientist explaining why the sky is blue', 'a chef talking about street food in Vietnam', 'a guide explaining safety rules at a water park',
    'a job interview candidate describing their strengths', 'a language exchange partner introducing themselves', 'an estate agent showing an apartment',
    'a fitness app giving a morning motivation message', 'a hiker describing getting lost in the mountains', 'a bank message about a new card',
    'a festival organiser announcing schedule changes', 'a parent describing a typical morning with three kids', 'a recycling guide for a new neighbourhood',
]


def level_menu():
    from appchat.types import InlineKeyboardButton, InlineKeyboardMarkup
    b = lambda text, data: InlineKeyboardButton(text=text, callback_data=data)
    return InlineKeyboardMarkup(inline_keyboard=[
        [b('A1', 'listening:level:A1'), b('A2', 'listening:level:A2'), b('B1', 'listening:level:B1')],
        [b('B2', 'listening:level:B2'), b('C1', 'listening:level:C1'), b('C2', 'listening:level:C2')],
        [b(tr('bot.listening.level_menu.luyen_nghe'), 'menu:listening')],
    ])


def exercise_keyboard(attempt_id, question=False):
    from appchat.types import InlineKeyboardButton, InlineKeyboardMarkup
    b = lambda text, data: InlineKeyboardButton(text=text, callback_data=data)
    if question:
        return InlineKeyboardMarkup(inline_keyboard=[
            [b('A', f'listening:ans:{attempt_id}:A'), b('B', f'listening:ans:{attempt_id}:B'), b('C', f'listening:ans:{attempt_id}:C'), b('D', f'listening:ans:{attempt_id}:D')],
            [b(tr('bot.listening.exercise_keyboard.nghe_lai'), f'listening:replay:{attempt_id}')],
            [b(tr('bot.listening.exercise_keyboard.thoat_bai'), 'menu:listening')],
        ])
    return InlineKeyboardMarkup(inline_keyboard=[
        [b(tr('bot.listening.exercise_keyboard.bat_dau_cau_hoi'), f'listening:question:{attempt_id}')],
        [b(tr('bot.listening.exercise_keyboard.nghe_lai'), f'listening:replay:{attempt_id}'), b('📜 Transcript', f'listening:transcript:{attempt_id}')],
        [b(tr('bot.listening.exercise_keyboard.bai_khac'), 'listening:new')],
        [b(tr('bot.menu.chat_menu.menu_chinh'), 'menu:home')],
    ])


_OPT_PREFIX = re.compile(r'^\s*(?:\(?([A-Da-d])[\).:\-]|([A-Da-d])\s+[\-–—]|([1-4])[\).:])\s+')


def _strip_option_label(text):
    return _OPT_PREFIX.sub('', str(text or '').strip(), count=1).strip()


def _answer_letter(answer, raw_options, options):
    n = len(options)
    if isinstance(answer, bool):
        return ''
    if isinstance(answer, (int, float)) and float(answer).is_integer():
        i = int(answer)
        if 0 <= i < n:
            return chr(65 + i)
        if 1 <= i <= n:
            return chr(64 + i)
        return ''
    a = str(answer or '').strip()
    if not a:
        return ''
    low = a.lower()
    for i, opt in enumerate(options):
        if low == opt.lower() or low == str(raw_options[i]).strip().lower():
            return chr(65 + i)
    m = re.match(r'^(?:the\s+)?(?:correct\s+)?(?:answer|option|đáp án|dap an|choice)?\s*(?:is|là|:)?\s*\(?([A-Da-d])\)?(?:$|[\s).:,\-–—])', a, re.I)
    if m and ord(m.group(1).upper()) - 65 < n:
        return m.group(1).upper()
    if a.isdigit() and 1 <= int(a) <= n:
        return chr(64 + int(a))
    core = _strip_option_label(a).lower()
    for i, opt in enumerate(options):
        if core and core == opt.lower():
            return chr(65 + i)
    return ''


def _clean_questions(raw):
    questions = raw if isinstance(raw, list) else []
    out = []
    for q in questions[:6]:
        if not isinstance(q, dict):
            continue
        text = str(q.get('question') or '').strip()
        raw_options = q.get('options') or q.get('choices')
        if isinstance(raw_options, dict):
            raw_options = [raw_options[k] for k in sorted(raw_options)]
        if not text or not isinstance(raw_options, list) or len(raw_options) < 2:
            continue
        raw_options = [str(x).strip() for x in raw_options[:4]]
        opts = [_strip_option_label(x) for x in raw_options]
        if not all(opts) or len({o.lower() for o in opts}) != len(opts):
            continue
        answer = _answer_letter(q.get('answer', q.get('correct', q.get('correct_answer'))), raw_options, opts)
        if not answer:
            continue
        explanation = str(q.get('explanation') or '').strip()
        out.append({'question': text, 'options': opts, 'answer': answer, 'explanation': explanation})
    return out[:4] if len(out) >= 4 else out


def _prompt(student, recent, scenario=''):
    level=student['level']; goal=student.get('goal') or 'general Spanish'
    if recent:
        avoid='\n'.join(f"- {x.get('title','')} | {x.get('topic','')} | {x.get('situation','')}" for x in recent)
    else:
        avoid='(none)'
    ctx = language.language_context(student)
    S = 'simple Spanish' if language.support_is_target(ctx) else ctx['support_name_en']
    return f'''Create one high-quality Spanish listening comprehension lesson for {language.learner_phrase(ctx)}.
Level: {level}
Learning goal: {goal}
{language.region_line(ctx)}
Audio length: about 45-90 seconds when spoken at the learner-appropriate pace.
Target transcript length: {_LEVEL_WORDS.get(level, '90-140')} words.
For A1/A2, write short natural sentences with comfortable pauses and simple phrasing so the recording is easy to follow without sounding unnaturally slow. For B1+, increase natural connected speech gradually without making the transcript artificially difficult.

The audio must sound natural and useful for real life. Use one clear speaker, natural but level-appropriate Spanish, short connected sentences, and no textbook filler.
The listening library already contains these lessons. You MUST create a materially different topic, situation and transcript, not a paraphrase or renamed copy:
{avoid}

For this lesson, base the recording on this situation (adapt it naturally to the level): {scenario or 'any everyday situation not listed above'}.
Write exactly 4 comprehension questions, each with 4 different answer options; "answer" must be only the letter A, B, C or D of the correct option.

Return exactly one JSON object:
{{
  "title": "short lesson title",
  "topic": "topic",
  "situation": "real-life situation",
  "transcript": "complete Spanish transcript to be spoken",
  "questions": [
    {{"question":"...","options":["...","...","...","..."],"answer":"A","explanation":"brief explanation in {S}"}},
    {{"question":"...","options":["...","...","...","..."],"answer":"B","explanation":"brief explanation in {S}"}},
    {{"question":"...","options":["...","...","...","..."],"answer":"C","explanation":"brief explanation in {S}"}},
    {{"question":"...","options":["...","...","...","..."],"answer":"D","explanation":"brief explanation in {S}"}}
  ],
  "vocabulary": [
    {{"word":"...","meaning":"meaning in {S}"}},
    {{"word":"...","meaning":"meaning in {S}"}},
    {{"word":"...","meaning":"meaning in {S}"}}
  ]
}}
Do not put the answers into the transcript. Questions must test what is actually said, not outside knowledge.'''


def _level_speed(level):
    return float(_LISTENING_SPEED.get(str(level or '').upper(), 0.92))


def _level_style(level):
    return _LISTENING_STYLE.get(str(level or '').upper(), _LISTENING_STYLE['B1'])


def _audio_profile_path(path):
    return Path(str(path) + '.profile')


def _audio_profile_ok(path, level):
    marker=_audio_profile_path(path)
    try:
        return marker.exists() and marker.read_text(encoding='utf-8').strip() == f'{_LISTENING_AUDIO_PROFILE}|{str(level).upper()}|{_level_speed(level):.2f}'
    except Exception:
        return False


def _write_audio_profile(path, level):
    _audio_profile_path(path).write_text(f'{_LISTENING_AUDIO_PROFILE}|{str(level).upper()}|{_level_speed(level):.2f}', encoding='utf-8')


def _slow_or_adjust_audio(wav_bytes, level):
    speed=_level_speed(level)
    if abs(speed-1.0) < 0.01:
        return wav_bytes
    with tempfile.TemporaryDirectory(prefix='vozneli_listen_speed_') as d:
        src=Path(d)/'src.wav'; dst=Path(d)/'dst.wav'
        src.write_bytes(wav_bytes)
        try:
            import imageio_ffmpeg
            ffmpeg=imageio_ffmpeg.get_ffmpeg_exe()
        except Exception:
            ffmpeg='ffmpeg'
        subprocess.run([ffmpeg,'-y','-loglevel','error','-i',str(src),'-filter:a',f'atempo={speed:.2f}','-ar','24000','-ac','1',str(dst)],check=True,timeout=120)
        return dst.read_bytes()


def _to_mp3(wav_bytes):
    with tempfile.TemporaryDirectory(prefix='vozneli_listen_') as d:
        wav = Path(d) / 'audio.wav'
        mp3 = Path(d) / 'audio.mp3'
        wav.write_bytes(wav_bytes)
        try:
            import imageio_ffmpeg
            ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
        except Exception:
            ffmpeg = 'ffmpeg'
        subprocess.run([ffmpeg, '-y', '-loglevel', 'error', '-i', str(wav), '-codec:a', 'libmp3lame', '-b:a', '128k', str(mp3)], check=True, timeout=120)
        return mp3.read_bytes()


def _sendable_title(title):
    return ''.join(ch for ch in str(title or 'listening') if ch.isalnum() or ch in ' _-')[:80].strip() or 'listening'


def _audio_path_for_hash(content_hash):
    folder=config.DATA_DIR/'listening_audio'
    folder.mkdir(parents=True,exist_ok=True)
    return folder/f'{content_hash}.mp3'


def _wav_duration(wav_bytes):
    try:
        with wave.open(__import__('io').BytesIO(wav_bytes),'rb') as wf:
            return wf.getnframes()/float(wf.getframerate() or 1)
    except Exception:
        return None


async def _ensure_lesson_audio(lesson):
    path_text=str(lesson.get('audio_path') or '')
    level=str(lesson.get('level') or 'B1').upper()
    if path_text:
        path=Path(path_text)
        if not path.is_absolute():
            path=config.ROOT/path
        if path.exists() and path.stat().st_size>1000 and _audio_profile_ok(path, level):
            return path.read_bytes()
    wav,voice=await _speak(lesson['transcript'],level)
    wav=await asyncio.to_thread(_slow_or_adjust_audio,wav,level)
    mp3=await asyncio.to_thread(_to_mp3,wav)
    path=_audio_path_for_hash(lesson['content_hash'])
    path.write_bytes(mp3)
    _write_audio_profile(path,level)
    learner.update_listening_lesson_audio(int(lesson['id']),str(path),voice,_wav_duration(wav))
    return mp3


async def _attempt_from_lesson(chat_id, lesson):
    questions=json.loads(lesson.get('questions_json') or '[]') if isinstance(lesson.get('questions_json'),str) else lesson.get('questions_json') or []
    vocabulary=json.loads(lesson.get('vocabulary_json') or '[]') if isinstance(lesson.get('vocabulary_json'),str) else lesson.get('vocabulary_json') or []
    mp3=await _ensure_lesson_audio(lesson)
    attempt_id=learner.create_listening_attempt(chat_id,int(lesson['id']),lesson['level'],lesson['title'],lesson['topic'],lesson['situation'],lesson['transcript'],questions,vocabulary,lesson.get('audio_voice') or '')
    return attempt_id,lesson['title'],lesson['topic'],lesson['situation'],mp3


class ListeningError(RuntimeError):
    pass


def _tts_reason(exc):
    msg = str(exc or '')
    low = msg.lower()
    if 'http 429' in low or 'quota' in low or 'rate limit' in low or 'too_many_requests' in low or 'resource_exhausted' in low:
        return tr('bot.listening.tts_reason.api_key_da_het_luot_tao')
    if 'http 403' in low or 'permission' in low or 'api key not valid' in low or 'http 401' in low:
        return tr('bot.listening.tts_reason.api_key_khong_co_quyen_dung')
    if 'timeout' in low or 'timed out' in low or 'network' in low or 'connection' in low or 'fetch' in low:
        return tr('bot.listening.tts_reason.khong_ket_noi_duoc_toi_may')
    return tr('bot.listening.tts_reason.chua_tao_duoc_giong_doc_cho')


async def _speak(transcript, level):
    try:
        return await asyncio.to_thread(tts.synthesize, transcript, language.language_context()['target_locale'], _level_style(level))
    except Exception as first:
        config.logger.warning('[Listening] expressive TTS failed (%s); retry plain TTS', str(first)[:200])
        try:
            return await asyncio.to_thread(tts.synthesize_fast, transcript, language.language_context()['target_locale'])
        except Exception as second:
            raise ListeningError(_tts_reason(second or first)) from second


def _support(student=None):
    ctx = language.language_context(student)
    return f"{ctx['support']}@{ctx['target_locale']}"


async def _generate(chat_id, level_override=None):
    student=learner.get_student(chat_id)
    if level_override:
        student=dict(student); student['level']=level_override
    support=_support(student)
    learner.assign_listening_support(support)
    existing=learner.claim_unseen_listening_lesson(chat_id,student['level'],support)
    if existing:
        config.logger.info('[Listening] reuse unseen lesson id=%s level=%s title=%s; no AI/TTS generation',existing['id'],student['level'],existing['title'])
        return await _attempt_from_lesson(chat_id,existing)

    recent=learner.listening_lessons_for_prompt(student['level'],limit=40)
    scenarios=random.SystemRandom().sample(_SCENARIOS, k=min(4, len(_SCENARIOS)))
    last_error=None; best=None
    for generation_attempt in range(1,5):
        try:
            data=await asyncio.to_thread(ai.generate_json,_prompt(student,recent,scenarios[generation_attempt-1]),90)
        except Exception as e:
            config.logger.warning('[Listening] AI call failed attempt=%d: %s',generation_attempt,str(e)[:300])
            last_error=e; continue
        if not isinstance(data,dict):
            last_error=RuntimeError('Listening AI returned non-object JSON'); continue
        transcript=str(data.get('transcript') or '').strip(); title=str(data.get('title') or '').strip(); topic=str(data.get('topic') or '').strip(); situation=str(data.get('situation') or '').strip()
        questions=_clean_questions(data.get('questions'))
        vocabulary=data.get('vocabulary') if isinstance(data.get('vocabulary'),list) else []
        vocabulary=[{'word':str(x.get('word') or '').strip(),'meaning':str(x.get('meaning') or '').strip()} for x in vocabulary[:5] if isinstance(x,dict) and x.get('word')]
        if not title or not transcript or len(transcript.split())<25 or len(questions)<3:
            config.logger.warning('[Listening] content rejected attempt=%d title=%r words=%d questions=%d/%d',generation_attempt,title[:60],len(transcript.split()),len(questions),len(data.get('questions') or []) if isinstance(data.get('questions'),list) else 0)
            last_error=RuntimeError('Listening content validation failed'); continue
        candidate=(title,topic,situation,transcript,questions,vocabulary)
        duplicate=learner.find_similar_listening_lesson(student['level'],title,topic,situation,transcript,questions,vocabulary,threshold=0.72,support_lang=support)
        if duplicate:
            sim=float(duplicate.get('_similarity',0))
            config.logger.info('[Listening] duplicate candidate rejected level=%s attempt=%d existing_id=%s similarity=%.3f; regenerating',student['level'],generation_attempt,duplicate['id'],sim)
            if sim<0.9 and (best is None or sim<best[0]):
                best=(sim,candidate)
            recent=learner.listening_lessons_for_prompt(student['level'],limit=60)
            last_error=RuntimeError('Listening duplicate candidate')
            continue
        best=(0.0,candidate); break
    if best is None:
        if isinstance(last_error,ListeningError):
            raise last_error
        if last_error and 'validation' in str(last_error):
            raise ListeningError(tr('bot.listening.generate.ai_tra_ve_bai_nghe_chua')) from last_error
        if last_error and 'duplicate' in str(last_error):
            raise ListeningError(tr('bot.listening.generate.ai_chi_tao_ra_bai_trung')) from last_error
        raise ListeningError(tr('bot.listening.generate.chua_goi_duoc_ai_de_tao')) from last_error

    title,topic,situation,transcript,questions,vocabulary=best[1]
    wav,voice=await _speak(transcript,student['level'])
    wav=await asyncio.to_thread(_slow_or_adjust_audio,wav,student['level'])
    mp3=await asyncio.to_thread(_to_mp3,wav)
    provisional_hash=learner.listening_content_hash(student['level'],title,topic,situation,transcript,questions,vocabulary)
    path=_audio_path_for_hash(provisional_hash); path.write_bytes(mp3); _write_audio_profile(path,student['level'])
    lesson,created=learner.create_listening_lesson(student['level'],title,topic,situation,transcript,questions,vocabulary,str(path),voice,_wav_duration(wav),support_lang=support)
    if not created:
        path.unlink(missing_ok=True)
        return await _attempt_from_lesson(chat_id,lesson)
    attempt_id=learner.create_listening_attempt(chat_id,int(lesson['id']),student['level'],title,topic,situation,transcript,questions,vocabulary,voice)
    config.logger.info('[Listening] new lesson published id=%s level=%s title=%s',lesson['id'],student['level'],title)
    return attempt_id,title,topic,situation,mp3


def _is_mp3(data):
    return bool(data) and (data[:3] == b'ID3' or (len(data) > 1 and data[0] == 0xFF and (data[1] & 0xE0) == 0xE0))


def _cloud_lesson(content, level):
    if not isinstance(content, dict):
        raise ValueError('content')
    title=str(content.get('title') or '').strip()[:160]; topic=str(content.get('topic') or '').strip()[:160]
    situation=str(content.get('situation') or '').strip()[:300]; transcript=str(content.get('transcript') or '').strip()[:6000]
    questions=_clean_questions(content.get('questions'))
    vocabulary=content.get('vocabulary') if isinstance(content.get('vocabulary'),list) else []
    vocabulary=[{'word':str(x.get('word') or '').strip()[:60],'meaning':str(x.get('meaning') or '').strip()[:200]} for x in vocabulary[:8] if isinstance(x,dict) and x.get('word')]
    if not title or len(transcript.split())<25 or len(questions)<3:
        raise ValueError('content')
    return title,topic,situation,transcript,questions,vocabulary


async def import_cloud(chat_id, level, master_id, content, audio=b'', voice='', duration=None):
    student=learner.get_student(chat_id)
    support=_support(student)
    level=str(level or student.get('level') or 'A2').upper()
    title,topic,situation,transcript,questions,vocabulary=_cloud_lesson(content, level)
    lesson,created=learner.create_listening_lesson(level,title,topic,situation,transcript,questions,vocabulary,'',str(voice or '')[:60],duration,support_lang=support,cloud_master_id=master_id)
    had_audio=False
    if _is_mp3(audio) and len(audio)>1000:
        path=_audio_path_for_hash(lesson['content_hash'])
        if created or not _audio_profile_ok(path, level):
            path.write_bytes(audio); _write_audio_profile(path, level)
            learner.update_listening_lesson_audio(int(lesson['id']),str(path),str(voice or lesson.get('audio_voice') or '')[:60],duration)
            lesson=learner.get_listening_lesson(int(lesson['id']))
        had_audio=True
    attempt_id,_title,_topic,_situation,mp3=await _attempt_from_lesson(chat_id,lesson)
    return attempt_id,int(lesson['id']),mp3,had_audio,support


def _question_text(attempt, idx):
    q = attempt['questions'][idx]
    opts = '\n'.join(f'<b>{chr(65+i)}.</b> {html.escape(x)}' for i, x in enumerate(q['options']))
    return tr('bot.listening.question_text.listening_cau_chon_dap_an_ben', idx=idx+1, count=len(attempt['questions']), question=html.escape(q['question']), opts=opts)


async def _edit_or_send(message, text, reply_markup=None, parse_mode='HTML'):
    if not message or not message.chat:
        return None
    if getattr(message, 'text', None):
        try:
            await message.edit_text(text, reply_markup=reply_markup, parse_mode=parse_mode)
            return message
        except Exception as e:
            if 'message is not modified' in str(e).lower():
                return message
    try:
        return await message.bot.send_message(chat_id=message.chat.id, text=text, reply_markup=reply_markup, parse_mode=parse_mode)
    except Exception:
        return None


@router.callback_query(F.data == 'menu:listening')
async def cb_menu(c: CallbackQuery):
    await c.answer()
    if c.message:
        await _edit_or_send(c.message, tr('bot.listening.cb_menu.luyen_nghe_nghe_tieng_anh_hieu'), menu.listening_menu())


@router.message(Command('listening'))
async def listening_cmd(m: Message):
    await m.answer(tr('bot.listening.listening_cmd.luyen_nghe_chon_mot_che_do'), reply_markup=menu.listening_menu(), parse_mode='HTML')


@router.callback_query(F.data == 'listening:level')
async def cb_level(c: CallbackQuery):
    await c.answer()
    if c.message:
        await _edit_or_send(c.message, tr('bot.listening.cb_level.chon_trinh_do_bai_nghe_bot'), level_menu())


async def _start(c_or_m, level=None):
    chat_id = c_or_m.message.chat.id if isinstance(c_or_m, CallbackQuery) else c_or_m.chat.id
    source_message = c_or_m.message if isinstance(c_or_m, CallbackQuery) else c_or_m
    if isinstance(c_or_m, CallbackQuery):
        await c_or_m.answer(tr('bot.listening.start.dang_tao_bai_nghe'))
    status = None
    if source_message:
        status = await _edit_or_send(source_message, tr('bot.listening.start.dang_chuan_bi_bai_nghe_ai'))
    try:
        attempt_id, title, topic, situation, mp3 = await _generate(chat_id, level)
        caption = tr('bot.listening.start.chu_de_level_hay_nghe_it', title=html.escape(title), topic=html.escape(topic or situation or "Listening"), level=html.escape(learner.get_listening_attempt(attempt_id)["level"]))
        await source_message.bot.send_audio(chat_id=chat_id, audio=BufferedInputFile(mp3, filename=f'{_sendable_title(title)}.mp3'), caption=caption, reply_markup=exercise_keyboard(attempt_id), parse_mode='HTML')
        if status:
            try:
                await status.delete()
            except Exception:
                pass
    except Exception as e:
        config.logger.exception('[Listening] generation failed: %s', e)
        reason = str(e) if isinstance(e, ListeningError) else tr('bot.listening.start.co_loi_khi_chuan_bi_bai')
        text = tr('bot.listening.start.chua_tao_duoc_bai_nghe_moi', reason=html.escape(reason))
        if status:
            await _edit_or_send(status, text, menu.listening_menu())
        elif source_message:
            await _edit_or_send(source_message, text, menu.listening_menu())


@router.callback_query(F.data == 'listening:new')
async def cb_new(c: CallbackQuery):
    await _start(c)


@router.callback_query(F.data.startswith('listening:level:'))
async def cb_level_start(c: CallbackQuery):
    await _start(c, c.data.rsplit(':', 1)[1])


@router.callback_query(F.data.startswith('listening:question:'))
async def cb_question(c: CallbackQuery):
    await c.answer()
    attempt_id = int(c.data.rsplit(':', 1)[1])
    attempt = learner.get_listening_attempt(attempt_id)
    if not attempt or attempt['chat_id'] != c.message.chat.id:
        return
    if attempt['status'] == 'completed':
        await _edit_or_send(c.message, tr('bot.listening.cb_question.bai_nay_da_hoan_thanh_hay'), menu.listening_menu())
        return
    learner.start_listening_attempt(attempt_id)
    attempt = learner.get_listening_attempt(attempt_id)
    await _edit_or_send(c.message, _question_text(attempt, attempt['current_index']), exercise_keyboard(attempt_id, True))


@router.callback_query(F.data.startswith('listening:ans:'))
async def cb_answer(c: CallbackQuery):
    parts = c.data.split(':')
    if len(parts) != 4:
        await c.answer()
        return
    attempt_id, answer = int(parts[2]), parts[3]
    attempt = learner.get_listening_attempt(attempt_id)
    if not attempt or attempt['chat_id'] != c.message.chat.id:
        await c.answer()
        return
    idx = attempt['current_index']
    if idx >= len(attempt['questions']) or attempt['status'] == 'completed':
        await c.answer(tr('bot.listening.cb_answer.bai_da_ket_thuc'))
        return
    q = attempt['questions'][idx]
    correct = answer == q['answer']
    result = learner.record_listening_answer(attempt_id, answer, correct)
    await c.answer(tr('bot.listening.cb_answer.chinh_xac') if correct else tr('bot.listening.cb_answer.chua_dung'))
    explanation = q.get('explanation') or (tr('bot.listening.cb_answer.dap_an_dung_la', answer=q['answer']))
    prefix = tr('bot.listening.cb_answer.dung') if correct else tr('bot.listening.cb_answer.chua_dung_dap_an', answer=q["answer"])
    if result['completed']:
        score = result['score']
        learner.update_listening_score(c.message.chat.id, score)
        learner.add_session(c.message.chat.id, 'listening', score, f'{attempt["title"]} — {score:.0f}%')
        await _edit_or_send(c.message, tr('bot.listening.cb_answer.hoan_thanh_bai_nghe_diem_diem', prefix=prefix, explanation=html.escape(explanation), score=format(score, '.0f'), listening=format(learner.get_student(c.message.chat.id)["listening"], '.1f')), menu.listening_menu())
    else:
        attempt = learner.get_listening_attempt(attempt_id)
        await _edit_or_send(c.message, f'{prefix}\n\n💡 {html.escape(explanation)}\n\n' + _question_text(attempt, attempt['current_index']), exercise_keyboard(attempt_id, True))


@router.callback_query(F.data.startswith('listening:transcript:'))
async def cb_transcript(c: CallbackQuery):
    await c.answer()
    attempt = learner.get_listening_attempt(int(c.data.rsplit(':', 1)[1]))
    if not attempt or attempt['chat_id'] != c.message.chat.id:
        return
    await c.message.answer(f'📜 <b>TRANSCRIPT</b>\n\n{html.escape(attempt["transcript"])}', reply_markup=exercise_keyboard(attempt['id']), parse_mode='HTML')


@router.callback_query(F.data.startswith('listening:replay:'))
async def cb_replay(c: CallbackQuery):
    await c.answer(tr('bot.listening.cb_replay.dang_tao_audio_nghe_lai'))
    attempt = learner.get_listening_attempt(int(c.data.rsplit(':', 1)[1]))
    if not attempt or attempt['chat_id'] != c.message.chat.id:
        return
    try:
        lesson = learner.get_listening_lesson(attempt.get('lesson_id')) if attempt.get('lesson_id') else None
        if not lesson:
            raise RuntimeError('Listening lesson not found')
        mp3 = await _ensure_lesson_audio(lesson)
        await c.message.answer_audio(BufferedInputFile(mp3, filename=f'{_sendable_title(attempt["title"])}.mp3'), caption=f'🔊 {html.escape(attempt["title"])}', reply_markup=exercise_keyboard(attempt['id']), parse_mode='HTML')
    except Exception as e:
        config.logger.exception('[Listening] replay failed: %s', e)


@router.callback_query(F.data == 'listening:stats')
async def cb_stats(c: CallbackQuery):
    await c.answer()
    stats = learner.listening_stats(c.message.chat.id)
    await _edit_or_send(c.message, tr('bot.listening.cb_stats.thong_ke_luyen_nghe_bai_da', attempts=stats["attempts"], completed=stats["completed"], avg=format(stats["avg"], '.0f'), best=format(stats["best"], '.0f'), listening=format(learner.get_student(c.message.chat.id)["listening"], '.1f')), menu.listening_menu())
