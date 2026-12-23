from .common import *
from appchat.types import InlineKeyboardMarkup, InlineKeyboardButton, WebAppInfo
from system import lesson_engine, language, lesson_audio, billing, teacher, product

router = Router()
learner.init_db()


def _clean_text(value, fallback=''):
    if value is None:
        return fallback
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, (int, float, bool)):
        return str(value)
    if isinstance(value, list):
        parts = []
        for item in value:
            text = _clean_text(item)
            if text:
                parts.append(text)
        return '\n'.join(parts)
    if isinstance(value, dict):
        preferred = ('explanation_vi', 'explanation', 'instruction_vi', 'question',
                     'prompt', 'text', 'answer', 'meaning_vi', 'title', 'content')
        parts = []
        used = set()
        for key in preferred:
            if key in value and value[key] not in (None, ''):
                val = _clean_text(value[key])
                if val:
                    label = {
                        'explanation_vi': '', 'explanation': '', 'instruction_vi': '',
                        'question': '', 'prompt': '', 'text': '', 'answer': tr('bot.lesson.clean_text.dap_an') + ' ',
                        'meaning_vi': '', 'title': '', 'content': ''
                    }.get(key, '')
                    parts.append(f'{label}{val}')
                    used.add(key)
        for key, val in value.items():
            if key in used or val in (None, ''):
                continue
            val_text = _clean_text(val)
            if val_text:
                parts.append(val_text)
        return '\n'.join(dict.fromkeys(parts))
    return str(value)


def _as_items(value):
    if value is None:
        return []
    if isinstance(value, dict):
        return [value]
    if isinstance(value, list):
        return [x for x in value if isinstance(x, dict)]
    return []


def _format_grammar(value, student=None):
    if isinstance(value, dict):
        title = _clean_text(value.get('title'))
        explanation = _clean_text(value.get('explanation_vi') or value.get('explanation'))
        if student is not None and language.mode(student) == 'immersion':
            explanation = _clean_text(value.get('explanation_en') or value.get('explanation') or explanation)
        elif student is not None and language.mode(student) == 'balanced':
            explanation = _clean_text(value.get('explanation_vi') or value.get('explanation_en') or value.get('explanation'))
        lines = []
        if title:
            lines.append(f'<b>{html.escape(title)}</b>')
        if explanation:
            lines.append(html.escape(explanation))
        return '\n'.join(lines)
    return html.escape(_clean_text(value))


def _format_speaking(value, student=None):
    if isinstance(value, dict):
        lines = []
        instruction = _clean_text(value.get('instruction_vi'))
        if student is not None and language.mode(student) == 'immersion':
            instruction = _clean_text(value.get('instruction_en') or value.get('instruction_vi'))
        elif student is not None and language.mode(student) == 'balanced':
            instruction = _clean_text(value.get('instruction_vi') or value.get('instruction_en'))
        p1 = _clean_text(value.get('prompt_1'))
        p2 = _clean_text(value.get('prompt_2'))
        if instruction:
            lines.append(html.escape(instruction))
        if p1:
            lines.append(f'• {html.escape(p1)}')
        if p2:
            lines.append(f'• {html.escape(p2)}')
        if not lines:
            lines.append(html.escape(_clean_text(value)))
        return '\n'.join(lines)
    return html.escape(_clean_text(value))


def _format_practice(value, student=None):
    if isinstance(value, dict):
        lines = []
        question = _clean_text(value.get('question'))
        answer = _clean_text(value.get('answer'))
        explanation = _clean_text(value.get('explanation_vi') or value.get('explanation'))
        if student is not None and language.mode(student) == 'immersion':
            explanation = _clean_text(value.get('explanation_en') or value.get('explanation') or explanation)
        elif student is not None and language.mode(student) == 'balanced':
            explanation = _clean_text(value.get('explanation_vi') or value.get('explanation_en') or value.get('explanation'))
        if question:
            lines.append(f'❓ {html.escape(question)}')
        if answer:
            lines.append(tr('bot.lesson.format_practice.dap_an', answer=html.escape(answer)))
        if explanation:
            lines.append(f'📌 {html.escape(explanation)}')
        return '\n'.join(lines)
    return html.escape(_clean_text(value))




def _personal_block(chat_id, shared_meta):
    try:
        brief = teacher.lesson_brief(int(chat_id))
        note = teacher.personal_note_vi(brief)
    except Exception as exc:
        config.logger.warning('[Lesson] personal block unavailable for %s: %s', chat_id, exc)
        return ''
    if not note:
        return ''
    lines = note.split('\n')
    out = '<b>' + html.escape(lines[0]) + '</b>\n' + '\n'.join(html.escape(x) for x in lines[1:])
    if int((shared_meta or {}).get('_relevance') or 0) >= lesson_engine.RELEVANCE_CLAIM_MIN:
        out += ('\n' + tr('bot.lesson.personal_block.bai_hom_nay_duoc_chon_vi'))
    else:
        out += ('\n' + tr('bot.lesson.personal_block.khi_lam_bai_hom_nay_hay'))
    return out


async def build_lesson(chat_id, force_new=False):
    s = learner.get_student(chat_id)
    data = lesson_engine.choose_shared_lesson(chat_id, force_new=force_new)
    if not data:
        return s, None
    return s, data


async def send_lesson(m, topic=None, notify=True, force_new=False, shared=None):
    if notify:
        await m.answer(tr('bot.lesson.send_lesson.toi_dang_chon_mot_bai_hoc'))
    try:
        s = learner.get_student(m.chat.id)
        if shared is not None:
            data = lesson_engine._normalize_shared(shared, s)
        else:
            s, data = await build_lesson(m.chat.id, force_new=force_new)
        if not data:
            await m.answer(tr('bot.lesson.send_lesson.kho_bai_hoc_dang_duoc_khoi'), reply_markup=menu.back_home())
            return
        meta = data.get('_daily_meta', {})
        shared_meta = meta.get("_shared_meta", {})

        if not learner.shared_lesson_assets_ready(shared_meta):
            config.logger.warning('[LessonCache] selected lesson is not fully ready id=%s; refusing text-only delivery', shared_meta.get('id'))
            await m.answer(tr('bot.lesson.send_lesson.bai_hoc_nay_chua_co_du'), reply_markup=menu.back_home())
            return
        title = html.escape(_clean_text(data.get('title') or meta.get('title') or 'English Lesson'))
        intro_raw = data.get('introduction_vi', '')
        if language.mode(s) == 'immersion':
            intro_raw = data.get('introduction_en') or intro_raw
        intro = html.escape(_clean_text(intro_raw))
        category = html.escape(_clean_text(data.get('category') or meta.get('title') or ''))
        objectives = data.get('learning_objectives') or []
        difficulty = html.escape(_clean_text(data.get('difficulty') or 'standard'))
        estimated = html.escape(_clean_text(data.get('estimated_time') or 20))
        focus = data.get('focus') if isinstance(data.get('focus'), dict) else {}
        text = tr('bot.lesson.send_lesson.phut', title=title, category=category, difficulty=difficulty, estimated=estimated, intro=intro) + '\n'
        if objectives:
            text += ('\n' + tr('bot.lesson.send_lesson.muc_tieu_bai_hoc', items='\n'.join(f'• {html.escape(_clean_text(x))}' for x in objectives[:5])))
        if focus.get('communication_goal'):
            text += ('\n\n' + tr('bot.lesson.send_lesson.trong_tam_giao_tiep', clean_text=html.escape(_clean_text(focus.get('communication_goal')))))
        text += ('\n\n' + tr('bot.lesson.send_lesson.tu_vung') + '\n')
        for x in _as_items(data.get('vocabulary')):
            word = html.escape(_clean_text(x.get('word')))
            meaning_raw = x.get('meaning_vi') or x.get('meaning')
            if language.mode(s) == 'immersion':
                meaning_raw = x.get('meaning_en') or meaning_raw
            meaning = html.escape(_clean_text(meaning_raw))
            example = html.escape(_clean_text(x.get('example')))
            if word:
                line = f"• <b>{word}</b>"
                if meaning:
                    line += f" — {meaning}"
                text += line + "\n"
                if example:
                    text += f"  <i>{example}</i>\n"
        text += f"\n📖 <b>Grammar</b>\n{_format_grammar(data.get('grammar_point', ''), s)}"
        await m.answer(text, parse_mode='HTML')
        if str(getattr(getattr(m, 'chat', None), 'type', '') or '') == 'private':
            personal = await asyncio.to_thread(_personal_block, m.chat.id, shared_meta)
            if personal:
                await m.answer(personal, parse_mode='HTML')

        situations = data.get('situations')
        if isinstance(situations, list) and situations:
            for number, situation in enumerate(situations, 1):
                if not isinstance(situation, dict):
                    continue
                stitle = html.escape(_clean_text(situation.get('title') or tr('bot.lesson.send_lesson.tinh_huong_2', number=number)))
                context_raw = situation.get('context_vi') or situation.get('context_en') or ''
                if language.mode(s) == 'immersion':
                    context_raw = situation.get('context_en') or context_raw
                context = html.escape(_clean_text(context_raw))
                block = tr('bot.lesson.send_lesson.tinh_huong', number=number, stitle=stitle)
                if context:
                    block += f"\n<i>{context}</i>"
                block += ('\n\n' + tr('bot.lesson.send_lesson.hoi_thoai'))
                for item in _as_items(situation.get('dialogue')):
                    speaker = html.escape(_clean_text(item.get('speaker') or 'Speaker'))
                    line = html.escape(_clean_text(item.get('text') or ''))
                    if line:
                        block += f"\n<b>{speaker}:</b> {line}"
                await m.answer(block, parse_mode='HTML')
        else:

            block = tr('bot.lesson.send_lesson.ban_ghi_hoi_thoai')
            audio_lines = lesson_audio.build_audio_script(data)
            for item in audio_lines:
                speaker = html.escape(_clean_text(item.get('speaker') or 'Speaker'))
                line = html.escape(_clean_text(item.get('text') or ''))
                if line:
                    block += f"\n<b>{speaker}:</b> {line}"
            await m.answer(block, parse_mode='HTML')

        ending = tr('bot.lesson.send_lesson.meo_nho', clean_text=html.escape(_clean_text(data.get('lesson_tip', ''))))
        ending += f"\n\n🗣️ <b>Speaking</b>\n{_format_speaking(data.get('speaking_prompt', ''), s)}"
        await m.answer(ending, parse_mode='HTML')

        vi_path = shared_meta.get("audio_vi_path")
        if vi_path and Path(vi_path).exists():
            try:
                await m.answer_voice(FSInputFile(vi_path), caption=tr('bot.lesson.send_lesson.huong_dan_luyen_noi_bang_tieng'))
            except Exception as e:
                config.logger.warning('[LessonCache] send VI audio failed: %s', e)

        image_path = shared_meta.get("image_path")
        if image_path and Path(image_path).exists():
            try:
                await m.bot.send_photo(m.chat.id, FSInputFile(image_path), caption=None)
            except Exception as e:
                config.logger.warning('[LessonCache] send image failed: %s', e)
        else:
            config.logger.info('[LessonCache] no cached image for shared lesson id=%s', shared_meta.get('id'))

        audio_path = shared_meta.get("audio_en_path")
        if audio_path and Path(audio_path).exists() and lesson_audio.is_synchronized(data):
            try:
                await m.bot.send_audio(
                    m.chat.id, FSInputFile(audio_path),
                    title=str(data.get('title', 'English Lesson'))[:64],
                    performer=product.NAME,
                )
            except Exception as e:
                config.logger.warning('[LessonCache] send EN audio failed: %s', e)
        elif audio_path and Path(audio_path).exists():

            config.logger.warning('[LessonCache] skip legacy unsynchronized EN audio for shared lesson id=%s', shared_meta.get('id'))
        elif shared_meta.get("audio_main_path") and Path(shared_meta["audio_main_path"]).exists():
            try:
                await m.bot.send_audio(
                    m.chat.id, FSInputFile(shared_meta["audio_main_path"]),
                    title=str(data.get('title', 'English Lesson'))[:64],
                    performer=product.NAME,
                )
            except Exception as e:
                config.logger.warning('[LessonCache] send main audio failed: %s', e)
        else:
            config.logger.info('[LessonCache] no cached EN audio for shared lesson id=%s', shared_meta.get('id'))

        learner.update_student(m.chat.id, sessions=s['sessions'] + 1)
        for x in _as_items(data.get('vocabulary')):
            if _clean_text(x.get('word')):
                learner.add_vocab(m.chat.id, _clean_text(x.get('word')), _clean_text(x.get('meaning_vi') or x.get('meaning_en') or x.get('meaning')))
        pronunciation = data.get('pronunciation') if isinstance(data.get('pronunciation'), dict) else {}
        if pronunciation.get('target') or pronunciation.get('mouth_tip'):
            block = tr('bot.lesson.send_lesson.phat_am', clean_text=html.escape(_clean_text(pronunciation.get('target'))))
            if pronunciation.get('explanation_vi'): block += f"\n{html.escape(_clean_text(pronunciation.get('explanation_vi')))}"
            if pronunciation.get('mouth_tip'): block += f"\n👄 {html.escape(_clean_text(pronunciation.get('mouth_tip')))}"
            await m.answer(block, parse_mode='HTML')
        listening = data.get('listening') if isinstance(data.get('listening'), dict) else {}
        if listening.get('questions'):
            qs='\n'.join(f"{i}. {html.escape(_clean_text(q.get('question') if isinstance(q,dict) else q))}" for i,q in enumerate(listening.get('questions',[])[:4],1))
            await m.answer(tr('bot.lesson.send_lesson.nghe_kiem_tra_hieu', qs=qs), parse_mode='HTML')
        speaking = data.get('speaking') if isinstance(data.get('speaking'), dict) else {}
        writing = data.get('writing') if isinstance(data.get('writing'), dict) else {}
        if speaking.get('prompts'):
            prompts='\n'.join(f"• {html.escape(_clean_text(x))}" for x in speaking.get('prompts',[])[:4])
            await m.answer(f"🎤 <b>Speaking Challenge</b>\n{html.escape(_clean_text(speaking.get('instruction_vi')))}\n{prompts}", parse_mode='HTML')
        if writing.get('prompt'):
            await m.answer(f"✍️ <b>Writing</b>\n{html.escape(_clean_text(writing.get('instruction_vi')))}\n\n{html.escape(_clean_text(writing.get('prompt')))}", parse_mode='HTML')
        practice = _format_practice(data.get('practice_question', ''), s)
        practice_items = data.get('practice') if isinstance(data.get('practice'), list) else []
        if practice_items:
            extra='\n'.join(f"{i}. {html.escape(_clean_text(x.get('question') if isinstance(x,dict) else x))}" for i,x in enumerate(practice_items[:6],1))
            practice += ('\n\n' + extra)
        quiz = data.get('quiz') if isinstance(data.get('quiz'), dict) else {}
        if quiz.get('questions'):
            qtext='\n'.join(f"{i}. {html.escape(_clean_text(q.get('question') if isinstance(q,dict) else q))}" for i,q in enumerate(quiz.get('questions',[])[:5],1))
            await m.answer(f"🧪 <b>Mini Quiz</b>\n{qtext}", parse_mode='HTML')
        review = data.get('review') if isinstance(data.get('review'), dict) else {}
        if review.get('quick_review'):
            rtext='\n'.join(f"• {html.escape(_clean_text(x))}" for x in review.get('quick_review',[])[:5])
            await m.answer(tr('bot.lesson.send_lesson.on_nhanh_cuoi_bai', rtext=rtext), parse_mode='HTML')
        await m.answer(f"📝 <b>Practice</b>\n{practice}", parse_mode='HTML', reply_markup=menu.lesson_actions())
        if shared_meta.get('id'):
            learner.record_lesson_exposure(m.chat.id, int(shared_meta.get('id')), s.get('level'))
    except Exception:
        config.logger.exception('lesson failed')
        return


@router.callback_query(F.data == 'menu:lesson')
async def cb_lesson(c: CallbackQuery):
    if not c.message:
        return
    if billing.is_vip(c.message.chat.id) and config.WEBAPP_BASE_URL:
        await c.answer(tr('bot.lesson.cb_lesson.mo_bai_hoc_ai'))
        await _safe_edit_message(c.message, tr('bot.lesson.cb_lesson.bai_hoc_ai_bai_hoc_co'), InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=tr('bot.lesson.cb_lesson.mo_bai_hoc_ai_2'), web_app=WebAppInfo(url=f'{config.WEBAPP_BASE_URL}/webapp/hoc-homnay'))],[InlineKeyboardButton(text=tr('bot.lesson.cb_lesson.menu_chinh'), callback_data='menu:home')]]))
        return
    await c.answer(tr('bot.lesson.cb_lesson.dang_chon_bai_hoc_hom_nay'))
    await _safe_edit_message(c.message,
        tr('bot.lesson.cb_lesson.dang_chuan_bi_bai_hoc_hom'))
    await send_lesson(c.message, notify=False)


@router.callback_query(F.data == 'lesson:new')
async def cb_new_lesson(c: CallbackQuery):
    await c.answer(tr('bot.lesson.cb_new_lesson.dang_chon_mot_bai_khac'))
    if c.message:
        await send_lesson(c.message, notify=True, force_new=True)


@router.callback_query(F.data == 'lesson:home')
async def cb_lesson_home(c: CallbackQuery):
    await c.answer()
    if c.message:
        await menu.edit_to_main_menu(c.message, vip=billing.is_vip(c.message.chat.id))


@router.message(Command('learn'))
async def learn(m: Message):
    await send_lesson(m)
