from .common import *
from appchat.types import InlineKeyboardMarkup, InlineKeyboardButton, WebAppInfo

router = Router()
learner.init_db()

@router.message(CommandStart())
async def start(m: Message):
    s = learner.get_student(m.chat.id)
    await menu.send_main_menu(m, _home_text(s), vip=billing.is_vip(m.chat.id))


@router.message(Command('hoithoai'))
async def live_conversation(m: Message):
    if not config.WEBAPP_BASE_URL:
        await m.answer(tr('bot.home.live_conversation.webapp_hoi_thoai_live_chua_duoc'))
        return
    if not billing.is_vip(m.chat.id):
        await m.answer(tr('bot.home.live_conversation.hoi_thoai_ai_live_tinh_nang'), parse_mode='Markdown')
        return
    url=f'{config.WEBAPP_BASE_URL}/webapp/profesor'
    markup=InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=tr('bot.home.live_conversation.mo_phong_hoi_thoai_live'), web_app=WebAppInfo(url=url))]])
    await m.answer(tr('bot.home.live_conversation.hoi_thoai_ai_live_ban_se'), reply_markup=markup, parse_mode='Markdown')

@router.message(Command('phiendich'))
async def live_translator(m: Message):
    if not config.WEBAPP_BASE_URL:
        await m.answer(tr('bot.home.live_translator.webapp_phien_dich_live_chua_duoc'))
        return
    if not billing.is_vip(m.chat.id):
        await m.answer(tr('bot.home.live_translator.phien_dich_giong_noi_live_tinh'), parse_mode='Markdown')
        return
    url = f'{config.WEBAPP_BASE_URL}/webapp/interprete'
    markup = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=tr('bot.home.live_translator.mo_phien_dich_live'), web_app=WebAppInfo(url=url))]])
    await m.answer(tr('bot.home.live_translator.phien_dich_giong_noi_live_dich'), reply_markup=markup, parse_mode='Markdown')


@router.message(Command('help'))
async def help_command(m: Message):
    await m.answer(help_text(), reply_markup=menu.back_home(), parse_mode='Markdown')


@router.message(Command('profile'))
async def profile(m: Message):
    s = learner.get_student(m.chat.id)
    a = learner.get_user_account(m.chat.id)
    p = learner.progress(m.chat.id)
    await m.answer(
        tr('bot.home.profile.ho_so_hoc_vien_ten_username', name=profile_name(a), level=p['level'], target_level=p['target_level'], learning_goal=i18n.enum_label('goal', a.get('learning_goal') or s['goal']), streak=p['streak'], sessions=a.get('sessions') or 0, vocab_count=p['vocab_count'], mistakes=p['mistakes']), reply_markup=menu.profile_menu(), parse_mode='Markdown')


@router.message(Command('progress'))
async def progress(m: Message):
    s = learner.progress(m.chat.id)
    await m.answer(
        tr('bot.home.progress.tien_do_level_speaking_10_listening', level=s['level'], target_level=s['target_level'], speaking=format(s['speaking'], '.1f'), listening=format(s['listening'], '.1f'), grammar=format(s['grammar'], '.1f'), vocabulary=format(s['vocabulary'], '.1f'), writing=format(s['writing'], '.1f'), vocab_count=s['vocab_count'], mistakes=s['mistakes'], streak=s['streak']), parse_mode='Markdown')


@router.callback_query(F.data == 'menu:home')
async def cb_home(c: CallbackQuery):
    await c.answer()
    if not c.message:
        return
    await menu.edit_to_main_menu(c.message, vip=billing.is_vip(c.message.chat.id))


@router.message(F.text == '🏠 Menu chính')
async def kb_home(m: Message):
    await menu.send_main_menu(m, tr('bot.menu.edit_to_main_menu.menu_chinh'), vip=billing.is_vip(m.chat.id))


@router.message(F.text == '📚 Học hôm nay')
async def kb_lesson(m: Message):
    await m.answer(tr('bot.home.kb_lesson.hoc_hom_nay'), reply_markup=menu.back_home(), parse_mode='Markdown')


@router.message(F.text == '🎤 Luyện nói')
async def kb_speaking(m: Message):
    await m.answer(tr('bot.home.kb_speaking.luyen_noi'), reply_markup=menu.speaking_menu(vip=billing.is_vip(m.chat.id)), parse_mode='Markdown')


@router.message(F.text == '🧠 Từ vựng')
async def kb_vocab(m: Message):
    await m.answer(tr('bot.home.kb_vocab.tu_vung'), reply_markup=menu.vocab_menu(), parse_mode='Markdown')


@router.message(F.text == '📖 Ngữ pháp')
async def kb_grammar(m: Message):
    await m.answer(tr('bot.home.kb_grammar.ngu_phap'), reply_markup=menu.grammar_menu(), parse_mode='Markdown')


@router.message(F.text == '🎧 Luyện nghe')
async def kb_listening(m: Message):
    await m.answer(tr('bot.home.kb_listening.luyen_nghe'), reply_markup=menu.listening_menu(), parse_mode='Markdown')


@router.message(F.text == '💬 Hội thoại AI')
async def kb_chat(m: Message):
    s = learner.get_student(m.chat.id)
    active = learner.get_active_chat_session(m.chat.id)
    state = tr('bot.home.kb_chat.dang_co_mot_phien_hoi_thoai') if active else tr('bot.home.kb_chat.chua_co_phien_hoi_thoai')
    await m.answer(tr('bot.home.kb_chat.hoi_thoai_tu_do_trinh_do', level=s["level"], goal=i18n.enum_label("goal", s["goal"]), state=state), reply_markup=menu.chat_menu(), parse_mode='Markdown')


@router.message(F.text == '📝 Quiz')
async def kb_quiz(m: Message):
    await m.answer('📝 **QUIZ**', reply_markup=menu.quiz_menu(), parse_mode='Markdown')


@router.message(F.text == '✍️ Luyện viết')
async def kb_writing(m: Message):
    await m.answer(tr('bot.home.kb_writing.luyen_viet'), reply_markup=menu.writing_menu(), parse_mode='Markdown')


@router.message(F.text == '🎭 Hội thoại tình huống')
async def kb_roleplay(m: Message):
    await m.answer(tr('bot.home.kb_roleplay.hoi_thoai_tinh_huong'), reply_markup=menu.roleplay_menu(), parse_mode='Markdown')


@router.message(F.text == '📊 Tiến độ')
async def kb_progress(m: Message):
    s = learner.progress(m.chat.id)
    await m.answer(tr('bot.home.kb_progress.tien_do_cua_ban_level_speaking', level=s["level"], target_level=s["target_level"], speaking=format(s["speaking"], '.1f'), listening=format(s["listening"], '.1f'), grammar=format(s["grammar"], '.1f'), vocabulary=format(s["vocabulary"], '.1f'), writing=format(s["writing"], '.1f'), vocab_count=s["vocab_count"], mistakes=s["mistakes"], streak=s["streak"]), reply_markup=menu.back_home(), parse_mode='Markdown')


@router.message(F.text == '⚙️ Hồ sơ & cài đặt')
async def kb_settings(m: Message):
    await m.answer(tr('bot.home.kb_settings.ho_so_cai_dat'), reply_markup=menu.settings_menu(), parse_mode='Markdown')


@router.message(F.text == '👑 VIP')
async def kb_vip(m: Message):
    await m.answer('👑 **VIP**', reply_markup=menu.vip_menu(), parse_mode='Markdown')


@router.callback_query(F.data == 'menu:listening')
async def cb_listening(c: CallbackQuery):
    await _edit(c, _menu_text('listening'), menu.listening_menu())

@router.callback_query(F.data == 'menu:speaking')
async def cb_speaking(c: CallbackQuery):
    await _edit(c, _menu_text('speaking'), menu.speaking_menu(vip=billing.is_vip(c.message.chat.id)))

@router.callback_query(F.data == 'menu:vocab')
async def cb_vocab(c: CallbackQuery):
    await _edit(c, _menu_text('vocab'), menu.vocab_menu())


@router.callback_query(F.data == 'menu:writing')
async def cb_writing(c: CallbackQuery):
    await _edit(c, tr('bot.home.cb_writing.luyen_viet_chon_dang_bai_ban'), menu.writing_menu())


@router.callback_query(F.data == 'menu:grammar')
async def cb_grammar(c: CallbackQuery):
    await _edit(c, _menu_text('grammar'), menu.grammar_menu())


@router.callback_query(F.data == 'menu:chat')
async def cb_chat(c: CallbackQuery):
    s = learner.get_student(c.message.chat.id)
    active = learner.get_active_chat_session(c.message.chat.id)
    state = tr('bot.home.kb_chat.dang_co_mot_phien_hoi_thoai') if active else tr('bot.home.kb_chat.chua_co_phien_hoi_thoai')
    await _edit(c, tr('bot.home.cb_chat.hoi_thoai_tu_do_trinh_do', level=s["level"], goal=i18n.enum_label("goal", s["goal"]), state=state), menu.chat_menu())

@router.callback_query(F.data == 'menu:roleplay')
async def cb_roleplay(c: CallbackQuery):
    await _edit(c, _menu_text('roleplay'), menu.roleplay_menu())


@router.callback_query(F.data == 'menu:quiz')
async def cb_quiz(c: CallbackQuery):
    await _edit(c, _menu_text('quiz'), menu.quiz_menu())


@router.callback_query(F.data == 'menu:vip')
async def cb_vip(c: CallbackQuery):
    await _edit(c, tr('bot.home.cb_vip.cac_goi_vip_chon_goi_vip'), menu.vip_menu())


@router.callback_query(F.data == 'menu:settings')
async def cb_settings(c: CallbackQuery):
    await _edit(c, _menu_text('settings'), menu.settings_menu())


@router.callback_query(F.data == 'menu:progress')
async def cb_progress(c: CallbackQuery):
    s = learner.progress(c.message.chat.id)
    await _edit(c,
        tr('bot.home.kb_progress.tien_do_cua_ban_level_speaking', level=s['level'], target_level=s['target_level'], speaking=format(s['speaking'], '.1f'), listening=format(s['listening'], '.1f'), grammar=format(s['grammar'], '.1f'), vocabulary=format(s['vocabulary'], '.1f'), writing=format(s['writing'], '.1f'), vocab_count=s['vocab_count'], mistakes=s['mistakes'], streak=s['streak']), menu.back_home())
