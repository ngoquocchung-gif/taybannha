import asyncio, html, secrets
from appchat import Router, F
from appchat.filters import Command
from appchat.types import Message, CallbackQuery
from system import ai, config, learner, menu, language
from system.i18n import tr

router = Router()
learner.init_db()

_SESSIONS = {}
_TOPICS = {
    'vocab': 'vocabulary',
    'grammar': 'grammar',
    'listening': 'listening comprehension',
    'picture': 'visual vocabulary',
    'speaking': 'speaking',
    'mixed': 'mixed Spanish skills',
}


def _session(chat_id):
    return _SESSIONS.get(int(chat_id))


def _question_prompt(level, topic, count=24):
    ctx = language.language_context({'level': level})
    S = 'simple Spanish' if language.support_is_target(ctx) else ctx['support_name_en']
    guidance = language.quiz_prompt({'level': level})
    return f"""Create a batch of {count} high-quality Spanish multiple-choice questions for {language.learner_phrase(ctx)} at CEFR level {level} about {topic}. {guidance}
{language.region_line(ctx)}
Return JSON only as an array of question objects with these fields: question, options, answer, explanation.
Rules:
- create exactly {count} different questions in this batch
- options must contain exactly 4 short choices
- answer must be 0, 1, 2 or 3
- only one option is correct
- explanation should briefly explain why the correct answer is right, written in {S}
- do not include A/B/C/D labels inside option text
- questions must be meaningfully different, not minor rewrites
- for listening comprehension, include a short Spanish listening passage in the question field and make the choices answer the passage
- keep every question appropriate for {level}
- avoid ambiguous answers and repeated vocabulary patterns
- keep each question concise so the full batch fits in the response
"""


def _normalize_question(data):
    if not isinstance(data, dict):
        raise ValueError('Quiz response is not an object')
    question = str(data.get('question') or '').strip()
    options = data.get('options') or []
    if not question or not isinstance(options, list) or len(options) != 4:
        raise ValueError('Quiz question is incomplete')
    options = [str(x).strip() for x in options]
    if any(not x for x in options):
        raise ValueError('Quiz options are incomplete')
    raw_answer = data.get('answer')
    if isinstance(raw_answer, int) and 0 <= raw_answer < 4:
        answer = raw_answer
    else:
        raw = str(raw_answer or '').strip()
        labels = {'A': 0, 'B': 1, 'C': 2, 'D': 3}
        answer = labels.get(raw.upper())
        if answer is None:
            answer = next((i for i, x in enumerate(options) if x.lower() == raw.lower()), None)
        if answer is None:
            raise ValueError('Quiz answer is invalid')
    explanation = str(data.get('explanation') or '').strip()
    return {'question': question, 'options': options, 'answer': answer, 'explanation': explanation}

def _normalize_batch(data):
    if isinstance(data, dict):
        data = data.get('questions') or data.get('items') or []
    if not isinstance(data, list):
        raise ValueError('Quiz batch response is not a list')
    out=[]; seen=set()
    for item in data:
        try:
            q=_normalize_question(item)
            key=(q['question'].strip().lower(), tuple(x.strip().lower() for x in q['options']))
            if key in seen:
                continue
            seen.add(key); out.append(q)
        except Exception:
            continue
    if len(out) < 8:
        raise ValueError(f'Quiz batch has too few valid questions: {len(out)}')
    return out


def _answer_menu(token, options, locked=False):
    rows = []
    if not locked:
        rows = [[menu._btn(f'{chr(65+i)}. {x}', f'quizanswer:{token}:{i}')] for i, x in enumerate(options)]
    rows.append([menu._btn('🏠 Quiz', 'menu:quiz'), menu._btn(tr('bot.menu.chat_menu.menu_chinh'), 'menu:home')])
    return menu.InlineKeyboardMarkup(inline_keyboard=rows)


def _question_text(session):
    q = session['question']
    return (
        tr('bot.quiz.question_text.quiz_cau_dung_chon_dap_an', topic_label=html.escape(session['topic_label']), number=session['number'], correct=session['correct'], answered=session['answered'], question=html.escape(q['question']))
    )


_BATCH_SIZE = 24
_REFILL_THRESHOLD = 6
_BATCH_LOCKS = {}
_BATCH_LOCK_GUARD = asyncio.Lock()

async def _batch_lock(key):
    async with _BATCH_LOCK_GUARD:
        lock=_BATCH_LOCKS.get(key)
        if lock is None:
            lock=asyncio.Lock(); _BATCH_LOCKS[key]=lock
        return lock

async def _generate_batch(level, topic_key, topic):
    key=(str(level).upper(), str(topic_key))
    lock=await _batch_lock(key)
    async with lock:
        if learner.quiz_bank_count(*key) >= _REFILL_THRESHOLD:
            return 0
        config.logger.info('[Quiz] batch generation level=%s topic=%s count=%d', key[0], key[1], _BATCH_SIZE)
        data=await asyncio.to_thread(ai.generate_json, _question_prompt(key[0], topic, _BATCH_SIZE), 120)
        questions=_normalize_batch(data)
        saved=learner.save_quiz_batch(key[0], key[1], questions)
        config.logger.info('[Quiz] batch saved level=%s topic=%s generated=%d inserted=%d pool=%d', key[0], key[1], len(questions), saved, learner.quiz_bank_count(*key))
        return saved

async def _maybe_refill(level, topic_key, topic):
    try:
        if learner.quiz_bank_count(level, topic_key) < _REFILL_THRESHOLD:
            await _generate_batch(level, topic_key, topic)
    except Exception:
        config.logger.exception('[Quiz] background batch refill failed level=%s topic=%s', level, topic_key)

async def _generate(chat_id, topic_key, reset=True):
    s=learner.get_student(chat_id)
    topic=_TOPICS.get(topic_key,'mixed Spanish skills')
    bank=language.bank_key(topic_key)
    if learner.quiz_bank_count(s['level'], bank) < _REFILL_THRESHOLD:
        await _generate_batch(s['level'], bank, topic)
    old=_SESSIONS.get(int(chat_id))
    used=[] if reset or not old or old.get('topic_key') != topic_key else list(old.get('used_ids') or [])
    q=learner.get_quiz_question(s['level'], bank, used)
    if not q:
        await _generate_batch(s['level'], bank, topic)
        q=learner.get_quiz_question(s['level'], bank, used)
    if not q:
        raise RuntimeError('Quiz question bank is empty')
    token=secrets.token_hex(5)
    used.append(int(q['id']))
    session={
        'token':token,'topic_key':topic_key,'topic_label':topic.replace(' comprehension','').title(),'question':q,
        'number':1 if reset or not old or old.get('topic_key') != topic_key else old['number']+1,
        'correct':0 if reset or not old or old.get('topic_key') != topic_key else old['correct'],
        'answered':0 if reset or not old or old.get('topic_key') != topic_key else old['answered'],
        'level':s['level'],'answered_current':False,'used_ids':used,
    }
    _SESSIONS[int(chat_id)]=session
    asyncio.create_task(_maybe_refill(s['level'],bank,topic))
    return session


async def _show_question(target, session):
    text = _question_text(session)
    markup = _answer_menu(session['token'], session['question']['options'])
    if isinstance(target, CallbackQuery):
        try:
            await target.message.edit_text(text, reply_markup=markup, parse_mode='HTML')
        except Exception:
            await target.message.answer(text, reply_markup=markup, parse_mode='HTML')
    else:
        await target.answer(text, reply_markup=markup, parse_mode='HTML')


@router.callback_query(F.data.startswith('quiz:'))
async def cb_quiz_action(c: CallbackQuery):
    action = c.data.split(':', 1)[1]
    if action not in _TOPICS:
        await c.answer()
        return
    await c.answer(tr('bot.quiz.cb_quiz_action.dang_tao_cau_hoi'))
    try:
        session = await _generate(c.message.chat.id, action, reset=True)
        await _show_question(c, session)
    except Exception as e:
        config.logger.exception('[Quiz] generation failed: %s', e)
        await c.message.edit_text(tr('bot.quiz.cb_quiz_action.khong_the_tao_cau_hoi_luc'), reply_markup=menu.quiz_menu(), parse_mode='HTML')


@router.callback_query(F.data.startswith('quizanswer:'))
async def cb_quiz_answer(c: CallbackQuery):
    parts = c.data.split(':')
    if len(parts) != 3:
        await c.answer()
        return
    token, raw_index = parts[1], parts[2]
    session = _session(c.message.chat.id)
    if not session or session.get('token') != token:
        await c.answer(tr('bot.quiz.cb_quiz_answer.cau_hoi_nay_da_het_hieu'), show_alert=True)
        return
    if session.get('answered_current'):
        await c.answer(tr('bot.quiz.cb_quiz_answer.ban_da_tra_loi_cau_nay'), show_alert=False)
        return
    try:
        index = int(raw_index)
    except ValueError:
        await c.answer()
        return
    q = session['question']
    if index < 0 or index >= len(q['options']):
        await c.answer()
        return
    session['answered_current'] = True
    session['answered'] += 1
    correct = index == q['answer']
    if correct:
        session['correct'] += 1
    letter = chr(65 + q['answer'])
    result = tr('bot.quiz.cb_quiz_answer.chinh_xac') if correct else tr('bot.quiz.cb_quiz_answer.chua_dung_dap_an_dung_la', letter=letter, options=html.escape(q["options"][q["answer"]]))
    explanation = html.escape(q['explanation']) if q['explanation'] else ''
    text = (
        tr('bot.quiz.cb_quiz_answer.quiz_diem_hien_tai', topic_label=html.escape(session['topic_label']), question=html.escape(q['question']), result=result, explanation=('💡 ' + explanation + chr(10)) if explanation else '', correct=session['correct'], answered=session['answered'])
    )
    next_markup = menu.InlineKeyboardMarkup(inline_keyboard=[
        [menu._btn(tr('bot.quiz.cb_quiz_answer.cau_tiep_theo'), f'quiznext:{token}')],
        [menu._btn(tr('bot.quiz.cb_quiz_answer.lam_lai_quiz'), f'quizrestart:{session["topic_key"]}'), menu._btn('🏠 Quiz', 'menu:quiz')],
        [menu._btn(tr('bot.menu.chat_menu.menu_chinh'), 'menu:home')],
    ])
    await c.answer(tr('bot.quiz.cb_quiz_answer.dung') if correct else tr('bot.quiz.cb_quiz_answer.chua_dung'))
    try:
        await c.message.edit_text(text, reply_markup=next_markup, parse_mode='HTML')
    except Exception:
        await c.message.answer(text, reply_markup=next_markup, parse_mode='HTML')


@router.callback_query(F.data.startswith('quiznext:'))
async def cb_quiz_next(c: CallbackQuery):
    token = c.data.split(':', 1)[1]
    session = _session(c.message.chat.id)
    if not session or session.get('token') != token:
        await c.answer(tr('bot.quiz.cb_quiz_next.phien_quiz_da_het_hieu_luc'), show_alert=True)
        return
    await c.answer(tr('bot.quiz.cb_quiz_next.dang_lay_cau_hoi'))
    try:
        new_session = await _generate(c.message.chat.id, session['topic_key'], reset=False)
        await _show_question(c, new_session)
    except Exception as e:
        config.logger.exception('[Quiz] next generation failed: %s', e)
        await c.message.edit_text(tr('bot.quiz.cb_quiz_next.khong_tao_duoc_cau_tiep_theo'), reply_markup=menu.quiz_menu(), parse_mode='HTML')


@router.callback_query(F.data.startswith('quizrestart:'))
async def cb_quiz_restart(c: CallbackQuery):
    action = c.data.split(':', 1)[1]
    await c.answer(tr('bot.quiz.cb_quiz_restart.dang_bat_dau_lai'))
    try:
        session = await _generate(c.message.chat.id, action, reset=True)
        await _show_question(c, session)
    except Exception as e:
        config.logger.exception('[Quiz] restart failed: %s', e)
        await c.message.edit_text(tr('bot.quiz.cb_quiz_restart.khong_the_bat_dau_quiz'), reply_markup=menu.quiz_menu(), parse_mode='HTML')


@router.message(Command('quiz'))
async def quiz_cmd(m: Message):
    try:
        session = await _generate(m.chat.id, 'mixed', reset=True)
        await _show_question(m, session)
    except Exception as e:
        config.logger.exception('[Quiz] command failed: %s', e)
        await m.answer(tr('bot.quiz.quiz_cmd.khong_the_tao_quiz_luc_nay'))
