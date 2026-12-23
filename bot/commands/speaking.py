import json
from appchat.types import InlineKeyboardButton, InlineKeyboardMarkup
from .common import *
from system import language, live_audio, live_teacher, teacher_memory

router = Router()
learner.init_db()

MODE_LABELS = {
    'free': ltr('bot.speaking.speaking.hoi_thoai_tu_do'),
    'teacher': ltr('bot.speaking.speaking.giao_vien_sua_loi'),
    'interview': ltr('bot.speaking.speaking.phong_van_xin_viec'),
    'pronunciation': ltr('bot.speaking.speaking.phat_am'),
    'roleplay': ltr('bot.speaking.speaking.dong_vai'),
}


def _challenge_prompt(student, mode, recent):
    recent_text = '\n'.join(f"- {x['title']}: {x['prompt_en']}" for x in recent) or '(none)'
    focus = {
        'free': 'daily life, opinions, personal experiences and natural conversation',
        'teacher': 'common learner mistakes, sentence building and natural spoken Spanish',
        'interview': 'realistic job interview questions and professional spoken Spanish',
        'pronunciation': 'short practical speaking prompts with clear, pronounceable sentences',
    }.get(mode, 'natural spoken Spanish')
    ctx = language.language_context(student)
    S = 'simple Spanish' if language.support_is_target(ctx) else ctx['support_name_en']
    return f'''Create one new Spanish speaking challenge for {language.learner_phrase(ctx)}.
Level: {student['level']}
Goal: {language.goal_en(student)}
{language.region_line(ctx)}
Mode: {mode}
Focus: {focus}

The learner has already seen these challenges. Do not repeat or lightly paraphrase them:
{recent_text}

Return exactly one JSON object with:
title: short title
a_prompt_en: the main Spanish speaking prompt, 1-3 sentences
prompt_vi: concise instruction in {S} (historical key name)
followups: array of 2-3 short Spanish follow-up questions
vocabulary: array of 3-6 useful Spanish words or phrases
grammar_focus: one useful grammar focus

Make the scenario genuinely different from the existing list. Keep it appropriate for the level: at A1 one short everyday goal (greet, order, ask a price) that a single short sentence can reach. Do not use dictionary notation inside string fields.'''


async def _new_challenge(chat_id, mode):
    student = learner.get_student(chat_id)
    existing = learner.claim_speaking_challenge(chat_id, student['level'], mode)
    if existing:
        return existing
    recent = learner.recent_speaking_challenges(chat_id, student['level'], mode, 15)
    prompt = _challenge_prompt(student, mode, recent)
    for _ in range(3):
        data = await asyncio.to_thread(ai.generate_json, prompt, 75, None, 4096)
        title = str(data.get('title') or '').strip()
        prompt_en = str(data.get('a_prompt_en') or data.get('prompt_en') or '').strip()
        if not title or not prompt_en:
            continue
        challenge = learner.create_speaking_challenge(
            student['level'], mode, title, prompt_en,
            data.get('prompt_vi', ''), data.get('followups', []),
            data.get('vocabulary', []), data.get('grammar_focus', ''),
        )
        if challenge:
            return challenge
        prompt += '\nThe previous candidate was too similar to an existing challenge. Generate a clearly different scenario.'
    raise RuntimeError('No unique speaking challenge generated')


async def _start_challenge(message, mode):
    challenge = await _new_challenge(message.chat.id, mode)
    learner.start_speaking_session(message.chat.id, challenge, mode=mode)
    followups = []
    try:
        followups = json.loads(challenge.get('followups_json') or '[]')
    except Exception:
        pass
    vocab = []
    try:
        vocab = json.loads(challenge.get('vocabulary_json') or '[]')
    except Exception:
        pass
    text = (
        f"🎤 <b>{html.escape(MODE_LABELS.get(mode, mode.title()))}</b>\n\n"
        f"🎯 <b>{html.escape(challenge['title'])}</b>\n\n"
        f"🇬🇧 <b>Speaking task</b>\n{html.escape(challenge['prompt_en'])}\n\n"
        f"🇻🇳 {html.escape(challenge.get('prompt_vi') or tr('bot.speaking.start_challenge.hay_tra_loi_bang_tieng_anh')) }"
    )
    if followups:
        text += ('\n\n' + tr('bot.speaking.start_challenge.goi_y_tiep_theo', items='\n'.join(f'• {html.escape(str(x))}' for x in followups)))
    if vocab:
        text += ('\n\n' + tr('bot.speaking.start_challenge.tu_cum_tu_huu_ich', items=', '.join(html.escape(str(x)) for x in vocab[:6])))
    text += ('\n\n' + tr('bot.speaking.start_challenge.gui_voice_bang_tieng_anh_de'))
    markup = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=tr('bot.speaking.start_challenge.gui_voice'), callback_data='speak:voicehelp'), InlineKeyboardButton(text=tr('bot.speaking.start_challenge.de_khac'), callback_data=f'speak:new:{mode}')],
        [InlineKeyboardButton(text=tr('bot.menu.writing_menu.thong_ke'), callback_data='speak:stats'), InlineKeyboardButton(text=tr('bot.speaking.start_challenge.luyen_noi'), callback_data='menu:speaking')],
    ])
    await message.answer(text, reply_markup=markup, parse_mode='HTML')


def _memory_note(memory):
    if not isinstance(memory, dict) or not memory.get('saved'):
        return ''
    bits = []
    for x in memory.get('mistakes') or []:
        bits.append(f"• {html.escape(str(x.get('label') or ''))}" + ((' ' + tr('bot.speaking.memory_note.lap_lai_lan', occurrences=int(x.get('occurrences') or 0))) if x.get('recurring') else ''))
    for x in memory.get('pronunciation') or []:
        bits.append(f"• 🔊 {html.escape(str(x.get('label') or ''))} ({html.escape(str(x.get('word') or ''))})")
    if not bits:
        return ''
    text = '\n\n' + tr('bot.speaking.memory_note.da_ghi_vao_bo_nho_hoc', bits='\n'.join(bits))
    if any(x.get('recurring') for x in memory.get('mistakes') or []):
        text += ('\n' + tr('bot.speaking.memory_note.giao_vien_se_on_lai_loi'))
    return text


@router.callback_query(F.data.startswith('speak:new:'))
async def cb_speak_new(c: CallbackQuery):
    await c.answer()
    if not c.message:
        return
    mode = c.data.split(':', 2)[2] or 'free'
    if mode == 'picture':
        if await require_vip(c, 'speaking_advanced'):
            await _start_picture(c.message)
        return
    if mode not in MODE_LABELS:
        mode = 'free'
    if mode != 'free' and not await require_vip(c, 'speaking_advanced'):
        return
    try:
        await _start_challenge(c.message, mode)
    except Exception as e:
        config.logger.exception('[Speaking] new challenge failed: %s', e)


@router.callback_query(F.data == 'speak:stats')
async def cb_speak_stats(c: CallbackQuery):
    await c.answer()
    if not c.message:
        return
    s = learner.speaking_stats(c.message.chat.id)
    text = (
        tr('bot.speaking.cb_speak_stats.thong_ke_luyen_noi_luot_noi', turns=s['turns'], sessions=s['sessions'], avg_score=format(s['avg_score'], '.1f'), best_score=format(s['best_score'], '.1f'))
    )
    if s['recent']:
        text += ('\n\n' + tr('bot.speaking.cb_speak_stats.gan_day') + '\n')
        for r in s['recent']:
            text += f"• {html.escape(r['title'] or r['mode'])} — {float(r['score'] or 0):.1f}/10\n"
    await c.message.edit_text(text, reply_markup=menu.speaking_menu(vip=billing.is_vip(c.message.chat.id)), parse_mode='HTML')


@router.callback_query(F.data == 'speak:retry')
async def cb_speak_retry(c: CallbackQuery):
    await c.answer()
    if not c.message:
        return
    row = learner.last_speaking_turn(c.message.chat.id)
    if not row:
        return
    sentence = str(row.get('retry_sentence') or row.get('natural_version') or row.get('corrected') or '').strip()
    if not sentence:
        return
    try:
        wav, voice_name = await asyncio.to_thread(tts.synthesize_fast, sentence, language.language_context()['target_locale'])
        await c.message.answer_voice(BufferedInputFile(wav, filename='speaking_retry.wav'), caption=tr('bot.speaking.cb_speak_retry.hay_noi_lai_cau_nay', voice_name=voice_name))
        await c.message.answer(tr('bot.speaking.cb_speak_retry.hay_noi_lai', sentence=html.escape(sentence)), reply_markup=menu.speaking_menu(vip=billing.is_vip(c.message.chat.id)), parse_mode='HTML')
    except Exception as e:
        config.logger.exception('[Speaking] retry TTS failed: %s', e)


PICTURE_SCENES = [
    ('A busy street market in the morning with fruit stalls, a seller weighing oranges and customers carrying bags',
     ltr('bot.speaking.speaking.mot_khu_cho_dong_nguoi_buoi')),
    ('A modern office where a woman presents a chart to three colleagues sitting around a table with laptops',
     ltr('bot.speaking.speaking.mot_van_phong_hien_dai_mot')),
    ('A family having a picnic in a green park, a dog running after a ball and children flying a kite',
     ltr('bot.speaking.speaking.mot_gia_dinh_di_da_ngoai')),
    ('A small cafe on a rainy day, a barista making coffee and a student studying by the window',
     ltr('bot.speaking.speaking.mot_quan_ca_phe_nho_ngay')),
    ('A train station platform with travellers holding suitcases, a departure board and a train arriving',
     ltr('bot.speaking.speaking.san_ga_tau_hanh_khach_keo')),
    ('A kitchen where a father and his daughter are cooking noodles together, vegetables on the counter',
     ltr('bot.speaking.speaking.trong_bep_bo_va_con_gai')),
    ('A beach at sunset with people swimming, a couple walking along the sand and a fishing boat far away',
     ltr('bot.speaking.speaking.bai_bien_luc_hoang_hon_nguoi')),
    ('A school classroom where a teacher points at the whiteboard and students raise their hands',
     ltr('bot.speaking.speaking.mot_lop_hoc_co_giao_chi')),
]


def _picture_markup():
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=tr('bot.speaking.start_challenge.gui_voice'), callback_data='speak:voicehelp'), InlineKeyboardButton(text=tr('bot.speaking.picture_markup.anh_khac'), callback_data='speak:picture')],
        [InlineKeyboardButton(text=tr('bot.speaking.start_challenge.luyen_noi'), callback_data='menu:speaking')],
    ])


async def _start_picture(message):
    import random
    student = learner.get_student(message.chat.id)
    scene_en, scene_vi = random.SystemRandom().choice(PICTURE_SCENES)
    title = tr('bot.speaking.start_picture.mo_ta_hinh_anh')
    prompt_en = f'Describe the picture in Spanish: what you can see, who the people are and what they are doing. Scene: {scene_en}.'
    challenge = None
    try:
        h = learner._speaking_hash(student['level'], 'picture', f'{title} — {scene_en[:60]}', prompt_en)
        challenge = learner.get_speaking_challenge_by_hash(h) or learner.create_speaking_challenge(
            student['level'], 'picture', f'{title} — {scene_en[:60]}', prompt_en,
            tr('bot.speaking.start_picture.hay_mo_ta_buc_tranh_bang'),
            [], ['hay', 'al fondo', 'a la izquierda / a la derecha', 'está + -ando / -iendo'], 'hay, estar + gerundio')
    except Exception as e:
        config.logger.warning('[Speaking] picture challenge failed: %s', e)
    if challenge:
        learner.start_speaking_session(message.chat.id, challenge, mode='picture')
    else:
        learner.start_speaking_session(message.chat.id, None, mode='picture', title=title)
    tips = (tr('bot.speaking.start_picture.goi_y_there_is_there_are'))
    if config.CLOUDFLARE_CREDENTIALS:
        await message.answer(tr('bot.speaking.start_picture.dang_ve_buc_tranh_cho_ban'))
        try:
            img = await asyncio.to_thread(image.lesson_image, scene_en, student['level'])
            await message.answer_photo(
                BufferedInputFile(img, filename='speaking_picture.jpg'),
                caption=tr('bot.speaking.start_picture.hay_mo_ta_buc_anh_nay'),
                reply_markup=_picture_markup())
            await message.answer(tips, parse_mode='HTML')
            return
        except Exception as e:
            config.logger.warning('[Speaking] picture generation failed: %s', str(e)[:300])
    note = (tr('bot.speaking.start_picture.chua_ve_duoc_anh_luc_nay') if config.CLOUDFLARE_CREDENTIALS else
            tr('bot.speaking.start_picture.chua_co_cloudflare_token_de_ve'))
    await message.answer(
        tr('bot.speaking.start_picture.mo_ta_hinh_anh_nen_ban', note=html.escape(note), scene_vi=html.escape(scene_vi), tips=tips),
        reply_markup=_picture_markup(), parse_mode='HTML')


@router.callback_query(F.data == 'speak:voicehelp')
async def cb_speak_voicehelp(c: CallbackQuery):
    await c.answer(tr('bot.speaking.cb_speak_voicehelp.gui_voice_tieng_anh_cho_toi'))


@router.callback_query(F.data.startswith('speak:'))
async def cb_speak_action(c: CallbackQuery):
    action = c.data.split(':', 1)[1]
    await c.answer()
    if not c.message:
        return
    if action in MODE_LABELS:
        if action != 'free' and not await require_vip(c, 'speaking_advanced'):
            return
        try:
            await _start_challenge(c.message, action)
        except Exception as e:
            config.logger.exception('[Speaking] challenge start failed mode=%s: %s', action, e)
        return
    if action == 'picture':
        if not await require_vip(c, 'speaking_advanced'):
            return
        await _start_picture(c.message)
        return
    if action == 'vnhelp':
        student = learner.get_student(c.message.chat.id)
        guide = (
            tr('bot.speaking.cb_speak_action.hay_gui_mot_cau_hoac_mot')
            if language.mode(student) == 'support' else
            tr('bot.speaking.cb_speak_action.hay_noi_bang_tieng_anh_toi')
        )
        await c.message.answer(guide, reply_markup=menu.back_home())
        return
    await _safe_edit_message(c.message, _menu_text('speaking'), menu.speaking_menu(vip=billing.is_vip(c.message.chat.id)))


@router.message(Command('speak'))
async def speak_cmd(m: Message):
    await m.answer(_menu_text('speaking'), reply_markup=menu.speaking_menu(vip=billing.is_vip(m.chat.id)), parse_mode='Markdown')


@router.message(F.voice)
async def voice(m: Message):
    active = learner.get_active_speaking_session(m.chat.id)
    active_mode = (active or {}).get('mode', 'free') if isinstance(active, dict) else 'free'
    if active_mode != 'free' and not billing.feature_allowed(m.chat.id, 'speaking_advanced'):
        await m.answer(tr('bot.speaking.voice.speaking_coach_nang_cao_la_tinh'), reply_markup=menu.vip_menu())
        return
    await m.answer(tr('bot.speaking.voice.toi_dang_nghe_va_phan_tich'))
    try:
        f = await m.bot.get_file(m.voice.file_id)
        data = await m.bot.download_file(f.file_path)
        audio = data.read()
        current = learner.get_student(m.chat.id)
        active = learner.get_active_speaking_session(m.chat.id)
        challenge_context = ''
        if active and active.get('prompt_en'):
            challenge_context = (
                f"The learner is currently practicing this speaking challenge:\n"
                f"Title: {active.get('title','')}\n"
                f"Task: {active.get('prompt_en','')}\n"
                f"Grammar focus: {active.get('grammar_focus','')}\n"
                f"Evaluate whether the answer addresses the task, but do not punish creative valid answers."
            )
        feedback_instruction = language.feedback_prompt(current)
        if challenge_context:
            feedback_instruction += '\n\n' + challenge_context
        private_chat = str(getattr(getattr(m, 'chat', None), 'type', '') or '') == 'private'
        learner_context = await asyncio.to_thread(live_teacher.feedback_context, m.chat.id) if private_chat else ''

        first_name = getattr(getattr(m, 'from_user', None), 'first_name', '') or ''
        live_instruction = await asyncio.to_thread(live_teacher.oneshot_instruction, m.chat.id, first_name)
        live_task = asyncio.create_task(live_audio.respond_to_voice(audio, system_instruction=live_instruction))
        feedback_task = asyncio.create_task(asyncio.to_thread(ai.transcribe_and_feedback, audio, feedback_instruction, learner_context))
        live_result = None
        feedback_result = None
        live_error = None
        feedback_error = None
        pending = {live_task, feedback_task}

        while pending:
            done, pending = await asyncio.wait(pending, return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                try:
                    value = task.result()
                except Exception as exc:
                    value = exc
                if task is live_task:
                    if isinstance(value, Exception):
                        live_error = value
                    else:
                        live_result = value
                        if value:
                            ogg, text_reply, model = value
                            if ogg:
                                await m.answer_voice(BufferedInputFile(ogg, filename='gemini_live_response.ogg'), caption='🎙️ AI Live')
                            elif text_reply:
                                await m.answer(text_reply, reply_markup=menu.speaking_menu(vip=billing.is_vip(m.chat.id)))
                else:
                    if isinstance(value, Exception):
                        feedback_error = value
                    else:
                        feedback_result = value
                        if isinstance(value, dict):
                            result = value
                            session_id = active.get('id') if active else learner.start_speaking_session(m.chat.id, None, mode='free', title=tr('bot.speaking.voice.voice_tu_do'))
                            challenge_id = active.get('challenge_id') if active else None
                            mode = active.get('mode') if active else 'free'
                            try:
                                learner.create_speaking_turn(session_id, m.chat.id, result, mode=mode, challenge_id=challenge_id)
                                stats = learner.speaking_stats(m.chat.id)
                                learner.update_student(m.chat.id, speaking=stats['avg_score'], sessions=current['sessions'] + 1)
                            except Exception as exc:
                                config.logger.warning('[Speaking] persistence/progress failed: %s', str(exc)[:400])
                            memory = None
                            try:
                                memory = await asyncio.to_thread(teacher_memory.record_voice_feedback, m.chat.id, result, private=private_chat)
                            except Exception as exc:
                                config.logger.warning('[Speaking] learner memory update failed: %s', str(exc)[:300])

                            feedback_html = (
                                tr('bot.speaking.voice.speaking_feedback_ban_noi_cau_sua', active=f"🎯 <b>{html.escape(str(active.get('title')))}</b>\n\n" if active and active.get('title') else '', transcript=html.escape(str(result.get('transcript', ''))), corrected=html.escape(str(result.get('corrected', ''))), natural_version=html.escape(str(result.get('natural_version', '') or result.get('corrected', ''))), grammar_feedback=html.escape(str(result.get('grammar_feedback', ''))), vocabulary_feedback=html.escape(str(result.get('vocabulary_feedback', ''))), pronunciation_feedback=html.escape(str(result.get('pronunciation_feedback', ''))), fluency_feedback=html.escape(str(result.get('fluency_feedback', ''))), score_10=html.escape(str(result.get('score_10', '-'))), encouragement=html.escape(str(result.get('encouragement', ''))), memory_note=_memory_note(memory))
                            )
                            markup = InlineKeyboardMarkup(inline_keyboard=[
                                [InlineKeyboardButton(text=tr('bot.speaking.voice.noi_lai_cau_dung'), callback_data='speak:retry')],
                                [InlineKeyboardButton(text=tr('bot.menu.speaking_menu.bai_noi_moi'), callback_data=f"speak:new:{mode}"), InlineKeyboardButton(text=tr('bot.menu.writing_menu.thong_ke'), callback_data='speak:stats')],
                                [InlineKeyboardButton(text=tr('bot.speaking.start_challenge.luyen_noi'), callback_data='menu:speaking')],
                            ])
                            await m.answer(feedback_html, parse_mode='HTML', reply_markup=markup)

        if feedback_error:
            config.logger.warning('[VoiceCoach] text feedback unavailable: %s', str(feedback_error)[:500])
        if live_error:
            config.logger.warning('[Gemini-Live] native audio unavailable: %s', str(live_error)[:500])

        if live_error and not live_result and isinstance(feedback_result, dict):
            fallback_text = str(feedback_result.get('natural_version') or feedback_result.get('corrected') or '').strip()
            if fallback_text:
                try:
                    wav, voice_name = await asyncio.wait_for(asyncio.to_thread(tts.synthesize_fast, fallback_text, language.language_context()['target_locale']), timeout=20)
                    await m.answer_voice(BufferedInputFile(wav, filename='speaking_tts_fallback.wav'), caption=f'🔊 TTS · {voice_name}')
                except Exception as exc:
                    config.logger.warning('[Speaking-TTS-Fallback] unavailable type=%s detail=%r', type(exc).__name__, str(exc)[:300])

        if not isinstance(feedback_result, dict) and not live_result:
            raise RuntimeError('speaking response unavailable')

    except Exception as e:
        config.logger.exception('[VoiceCoach] voice processing failed: %s', str(e)[:500])
        await m.answer(tr('bot.speaking.voice.toi_chua_the_xu_ly_voice'), reply_markup=menu.speaking_menu(vip=billing.is_vip(m.chat.id)))
