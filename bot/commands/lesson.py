from .common import *
from appchat.types import InlineKeyboardMarkup, InlineKeyboardButton, WebAppInfo
from system import billing

router = Router()
learner.init_db()


def _open_lessons():
    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=tr('bot.lesson.cb_lesson.mo_bai_hoc_ai_2'), web_app=WebAppInfo(url=f'{config.WEBAPP_BASE_URL}/webapp/leccion'))]])


@router.callback_query(F.data.in_({'menu:lesson', 'lesson:new'}))
async def cb_lesson(c: CallbackQuery):
    await c.answer()
    if c.message:
        await _safe_edit_message(c.message, tr('bot.lesson.cb_lesson.bai_hoc_ai_bai_hoc_co'), _open_lessons())


@router.callback_query(F.data == 'lesson:home')
async def cb_lesson_home(c: CallbackQuery):
    await c.answer()
    if c.message:
        await menu.edit_to_main_menu(c.message, vip=billing.is_vip(c.message.chat.id))


@router.message(Command('learn'))
async def learn(m: Message):
    await m.answer(tr('bot.lesson.cb_lesson.bai_hoc_ai_bai_hoc_co'), reply_markup=_open_lessons())
