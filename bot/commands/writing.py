from .common import *
from appchat.types import InlineKeyboardButton, InlineKeyboardMarkup
from system import language

router = Router()
learner.init_db()

MODE_LABELS = {
    'paragraph': ltr('bot.writing.writing.doan_van'),
    'email': 'Email',
    'opinion': ltr('bot.writing.writing.neu_quan_diem'),
    'story': ltr('bot.writing.writing.ke_chuyen'),
    'practical': ltr('bot.writing.writing.viet_thuc_te'),
}


def _challenge_prompt(student, mode, recent):
    recent_text='\n'.join(f"- {x['title']}: {x['prompt_en']}" for x in recent) or '(none)'
    focus={
        'paragraph':'short structured paragraphs about everyday life, experiences or familiar topics',
        'email':'realistic personal or professional emails with appropriate tone',
        'opinion':'clear opinions with reasons, examples and a simple conclusion',
        'story':'short narratives with sequence, detail and natural connectors',
        'practical':'real-world writing such as requests, messages, reviews, plans or explanations',
    }.get(mode,'practical Spanish writing')
    ctx = language.language_context(student)
    S = 'simple Spanish' if language.support_is_target(ctx) else ctx['support_name_en']
    return f'''Create one genuinely new Spanish writing challenge for {language.learner_phrase(ctx)}.
Level: {student['level']}
Goal: {language.goal_en(student)}
{language.region_line(ctx)}
Mode: {mode}
Focus: {focus}

The learner has already seen these challenges. Do not repeat or lightly paraphrase them:
{recent_text}

Return exactly one JSON object with:
title: short title
prompt_en: clear Spanish writing task
prompt_vi: concise instruction in {S} (historical key name)
requirements: array of 1-4 concrete communicative goals the text must reach (who, what, when, how polite), never a word count; at A1 a single short message must be enough
vocabulary: array of 3-6 useful words or phrases
 grammar_focus: one useful grammar focus

Make the task genuinely different. Do not merely rename people, places or dates.'''


async def _new_challenge(chat_id, mode):
    student=learner.get_student(chat_id)
    existing=learner.claim_writing_challenge(chat_id,student['level'],mode)
    if existing:return existing
    recent=learner.recent_writing_challenges(chat_id,student['level'],mode,15)
    prompt=_challenge_prompt(student,mode,recent)
    for _ in range(3):
        data=await asyncio.to_thread(ai.generate_json,prompt,75,None,4096)
        title=str(data.get('title') or '').strip()
        prompt_en=str(data.get('prompt_en') or '').strip()
        if not title or not prompt_en:continue
        challenge=learner.create_writing_challenge(student['level'],mode,title,prompt_en,data.get('prompt_vi',''),data.get('requirements',[]),data.get('vocabulary',[]),data.get('grammar_focus',''))
        if challenge:return challenge
        prompt+='\nThe previous candidate was too similar to an existing challenge. Generate a clearly different task.'
    raise RuntimeError('No unique writing challenge generated')


def _task_text(challenge):
    requirements=challenge.get('requirements') or []
    vocabulary=challenge.get('vocabulary') or []
    text=(tr('bot.writing.task_text.luyen_viet_writing_task', get=html.escape(MODE_LABELS.get(challenge.get('mode',''),challenge.get('mode','').title())), title=html.escape(challenge.get('title','')), prompt_en=html.escape(challenge.get('prompt_en','')), prompt_vi=html.escape(challenge.get('prompt_vi') or tr('bot.writing.task_text.hay_viet_bang_tieng_anh'))))
    if requirements:text+=('\n\n' + tr('bot.writing.task_text.yeu_cau', items='\n'.join(f'• {html.escape(str(x))}' for x in requirements[:6])))
    if vocabulary:text+=('\n\n' + tr('bot.writing.task_text.tu_cum_tu_goi_y', items=', '.join(html.escape(str(x)) for x in vocabulary[:6])))
    if challenge.get('grammar_focus'):text+=('\n\n' + tr('bot.writing.task_text.ngu_phap', grammar_focus=html.escape(str(challenge['grammar_focus']))))
    text+=('\n\n' + tr('bot.writing.task_text.hay_gui_bai_viet_bang_tin'))
    return text


@router.callback_query(F.data == 'menu:writing')
async def cb_writing_menu(c: CallbackQuery):
    await c.answer()
    text=tr('bot.writing.cb_writing_menu.luyen_viet_chon_dang_bai_ban')
    markup=InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=tr('bot.menu.writing_menu.doan_van'),callback_data='writing:new:paragraph'),InlineKeyboardButton(text='📧 Email',callback_data='writing:new:email')],
        [InlineKeyboardButton(text=tr('bot.menu.writing_menu.neu_quan_diem'),callback_data='writing:new:opinion'),InlineKeyboardButton(text=tr('bot.menu.writing_menu.ke_chuyen'),callback_data='writing:new:story')],
        [InlineKeyboardButton(text=tr('bot.menu.writing_menu.viet_thuc_te'),callback_data='writing:new:practical')],
        [InlineKeyboardButton(text=tr('bot.menu.writing_menu.thong_ke'),callback_data='writing:stats'),InlineKeyboardButton(text='🎯 Level',callback_data='writing:level')],
        [InlineKeyboardButton(text=tr('bot.menu.chat_menu.menu_chinh'),callback_data='menu:home')],
    ])
    await c.message.edit_text(text,reply_markup=markup,parse_mode='HTML')


@router.callback_query(F.data.startswith('writing:new:'))
async def cb_writing_new(c: CallbackQuery):
    await c.answer()
    if not c.message:return
    mode=c.data.split(':',2)[2] or 'paragraph'
    if mode not in MODE_LABELS:mode='paragraph'
    try:
        challenge=await _new_challenge(c.message.chat.id,mode)
        aid=learner.start_writing_attempt(c.message.chat.id,challenge)
        text=tr('bot.writing.cb_writing_new.phien', task_text=_task_text(challenge), aid=aid)
        markup=InlineKeyboardMarkup(inline_keyboard=[
            [InlineKeyboardButton(text=tr('bot.speaking.start_challenge.de_khac'),callback_data=f'writing:new:{mode}'),InlineKeyboardButton(text=tr('bot.menu.writing_menu.thong_ke'),callback_data='writing:stats')],
            [InlineKeyboardButton(text=tr('bot.writing.cb_writing_new.menu_luyen_viet'),callback_data='menu:writing'),InlineKeyboardButton(text=tr('bot.menu.chat_menu.menu_chinh'),callback_data='menu:home')],
        ])
        await c.message.edit_text(text,reply_markup=markup,parse_mode='HTML')
    except Exception as e:
        config.logger.exception('[Writing] new challenge failed: %s',e)


@router.callback_query(F.data == 'writing:stats')
async def cb_writing_stats(c: CallbackQuery):
    await c.answer()
    s=learner.writing_stats(c.message.chat.id)
    text=(tr('bot.writing.cb_writing_stats.thong_ke_luyen_viet_luot_viet', attempts=s['attempts'], completed=s['completed'], avg=format(s['avg'], '.1f'), best=format(s['best'], '.1f')))
    if s['recent']:
        text+=('\n\n' + tr('bot.writing.cb_writing_stats.gan_day', items='\n'.join(f"• {html.escape(str(x['title']))} — {float(x['score'] or 0):.1f}/10" for x in s['recent'])))
    await c.message.edit_text(text,reply_markup=InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=tr('bot.writing.cb_writing_stats.bai_moi'),callback_data='writing:new:paragraph')],[InlineKeyboardButton(text=tr('bot.writing.cb_writing_stats.luyen_viet'),callback_data='menu:writing')]]),parse_mode='HTML')


@router.callback_query(F.data == 'writing:level')
async def cb_writing_level(c: CallbackQuery):
    await c.answer()
    await c.message.edit_text(tr('bot.writing.cb_writing_level.chon_level_viet_thay_doi_level'),reply_markup=menu.level_menu(),parse_mode='HTML')


@router.message(Command('writing'))
async def writing_cmd(m: Message):
    await m.answer(tr('bot.writing.writing_cmd.luyen_viet_chon_dang_bai'),reply_markup=InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=tr('bot.menu.writing_menu.doan_van'),callback_data='writing:new:paragraph'),InlineKeyboardButton(text='📧 Email',callback_data='writing:new:email')],[InlineKeyboardButton(text=tr('bot.writing.writing_cmd.quan_diem'),callback_data='writing:new:opinion'),InlineKeyboardButton(text=tr('bot.menu.writing_menu.ke_chuyen'),callback_data='writing:new:story')],[InlineKeyboardButton(text=tr('bot.menu.writing_menu.viet_thuc_te'),callback_data='writing:new:practical')],[InlineKeyboardButton(text=tr('bot.menu.writing_menu.thong_ke'),callback_data='writing:stats')]]),parse_mode='HTML')


def _writing_active(m):
    try:
        return bool(learner.get_active_writing_attempt(m.chat.id))
    except Exception:
        return False


@router.message(F.text, ~F.text.startswith('/'), _writing_active)
async def cb_writing_submission(m: Message):
    attempt=learner.get_active_writing_attempt(m.chat.id)
    if not attempt:return
    submission=(m.text or '').strip()
    if len(submission)<3:return
    if len(submission)>12000:
        await m.answer(tr('bot.writing.cb_writing_submission.bai_viet_qua_dai_cho_mot'))
        return
    student=learner.get_student(m.chat.id)
    ctx=language.language_context(student)
    S='simple Spanish' if language.support_is_target(ctx) else ctx['support_name_en']
    prompt=f'''You are an expert Spanish writing coach for {language.learner_phrase(ctx)}.
Level: {student['level']}
Goal: {language.goal_en(student)}
Task: {attempt['prompt_en']}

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

Be specific. Do not invent errors. Keep Spanish examples in Spanish and explanations in {S}.'''
    try:
        result=await asyncio.to_thread(ai.generate_json,prompt,90,'newest')
        saved=learner.save_writing_feedback(attempt['id'],submission,result)
        score=float(saved.get('score') or 0)
        learner.update_writing_score(m.chat.id,score)
        for cat,key in [('grammar','grammar_feedback'),('vocabulary','vocabulary_feedback'),('structure','structure_feedback'),('style','style_feedback'),('spelling','spelling_feedback')]:
            if str(result.get(key) or '').strip():
                learner.add_mistake(m.chat.id,'writing_'+cat,submission,result.get('corrected',''),result.get(key,''))
        text=(tr('bot.writing.cb_writing_submission.ket_qua_bai_viet_10_ban', score=format(score, '.1f'), submission=html.escape(submission), corrected=html.escape(saved.get('corrected','')), natural_version=html.escape(saved.get('natural_version','')), grammar_feedback=html.escape(saved.get('grammar_feedback','')), vocabulary_feedback=html.escape(saved.get('vocabulary_feedback','')), structure_feedback=html.escape(saved.get('structure_feedback','')), style_feedback=html.escape(saved.get('style_feedback','')), spelling_feedback=html.escape(saved.get('spelling_feedback','')), strengths=html.escape(saved.get('strengths','')), improvements=html.escape(saved.get('improvements','')), model_answer=html.escape(saved.get('model_answer','')), next_task=html.escape(saved.get('next_task',''))))
        markup=InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=tr('bot.writing.cb_writing_submission.bai_viet_moi'),callback_data=f"writing:new:{attempt['mode']}"),InlineKeyboardButton(text=tr('bot.menu.writing_menu.thong_ke'),callback_data='writing:stats')],[InlineKeyboardButton(text=tr('bot.writing.cb_writing_new.menu_luyen_viet'),callback_data='menu:writing'),InlineKeyboardButton(text=tr('bot.menu.chat_menu.menu_chinh'),callback_data='menu:home')]])
        await m.answer(text,reply_markup=markup,parse_mode='HTML')
    except Exception as e:
        config.logger.exception('[Writing] submission failed: %s',e)
