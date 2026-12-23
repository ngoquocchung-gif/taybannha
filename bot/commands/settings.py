from .common import *
from system import language, review_coach

router = Router()
learner.init_db()


def _settings_summary(student, account):
    daily = int(account.get('daily_goal') or 1)
    notify = tr('bot.settings.settings_summary.bat') if int(account.get('notifications_enabled') or 0) else tr('bot.settings.settings_summary.tat')
    autoplay = tr('bot.settings.settings_summary.bat') if int(account.get('auto_play_audio') or 0) else tr('bot.settings.settings_summary.tat')
    translation = tr('bot.settings.settings_summary.hien') if int(account.get('show_translation') or 0) else tr('bot.settings.settings_summary.an')
    voice = account.get('voice') or tr('bot.settings.settings_summary.tu_dong_luan_phien')
    speed = float(account.get('voice_speed') or 1.0)
    return (
        tr('bot.settings.settings_summary.ho_so_cai_dat_trinh_do', level=student["level"], target_level=student["target_level"], goal=i18n.enum_label("goal", student["goal"]), correction=i18n.enum_label("correction", student["correction_mode"]), label=language.label(student), teacher_style=student["teacher_style"], voice=voice, speed=format(speed, '.1f'), daily=daily, notify=notify, autoplay=autoplay, translation=translation)
    )


@router.callback_query(F.data.startswith('settings:'))
async def cb_settings_action(c: CallbackQuery):
    action = c.data.split(':', 1)[1]
    await c.answer()
    if action == 'overview':
        s = learner.get_student(c.message.chat.id)
        a = learner.get_user_account(c.message.chat.id)
        await _safe_edit_message(c.message, _settings_summary(s, a), menu.settings_menu())
    elif action == 'profile':
        a = learner.get_user_account(c.message.chat.id)
        p = learner.progress(c.message.chat.id)
        await _safe_edit_message(c.message,
            tr('bot.settings.cb_settings_action.ho_so_hoc_vien_ten_username', name=profile_name(a), level=p["level"], target_level=p["target_level"], goal=i18n.enum_label("goal", a.get("learning_goal") or learner.get_student(c.message.chat.id).get("goal")) or tr('bot.home.profile.chua_dat'), streak=p["streak"], sessions=a.get("sessions") or 0, vocab_count=p["vocab_count"], mistakes=p["mistakes"]), menu.profile_menu())
    elif action == 'level':
        await _safe_edit_message(c.message, tr('bot.settings.cb_settings_action.chon_trinh_do_chon_muc_gan'), menu.level_menu())
    elif action == 'target':
        s = learner.get_student(c.message.chat.id)
        await _safe_edit_message(c.message, tr('bot.settings.cb_settings_action.trinh_do_muc_tieu_trinh_do', level=s["level"]), menu.target_level_menu())
    elif action == 'goal':
        await _safe_edit_message(c.message, tr('bot.settings.cb_settings_action.muc_tieu_hoc_ban_muon_dung'), menu.goal_menu())
    elif action == 'correction':
        await _safe_edit_message(c.message, tr('bot.settings.cb_settings_action.che_do_sua_loi_chon_muc'), menu.correction_menu())
    elif action == 'language':
        s = learner.get_student(c.message.chat.id)
        await _safe_edit_message(c.message, language.settings_text(s), menu.language_menu())
    elif action == 'teacher':
        await _safe_edit_message(c.message, tr('bot.settings.cb_settings_action.phong_cach_giao_vien_chon_cach'), menu.teacher_menu())
    elif action == 'voice':
        await _safe_edit_message(c.message, tr('bot.settings.cb_settings_action.giong_doc_hien_he_thong_tu'), menu.voice_menu())
    elif action == 'daily':
        await _safe_edit_message(c.message, tr('bot.settings.cb_settings_action.muc_tieu_moi_ngay_chon_so'), menu.daily_goal_menu())
    elif action == 'audio':
        a = learner.get_user_account(c.message.chat.id)
        await _safe_edit_message(c.message, tr('bot.settings.cb_settings_action.audio_hien_thi_tu_phat_audio', auto_play_audio=tr('bot.settings.settings_summary.bat') if a.get("auto_play_audio") else tr('bot.settings.settings_summary.tat'), show_translation=tr('bot.settings.settings_summary.hien') if a.get("show_translation") else tr('bot.settings.settings_summary.an')), menu.audio_settings_menu())
    elif action == 'notifications':
        a = learner.get_user_account(c.message.chat.id)
        await _safe_edit_message(c.message, tr('bot.settings.cb_settings_action.thong_bao_trang_thai', notifications_enabled=tr('bot.settings.settings_summary.bat') if a.get("notifications_enabled") else tr('bot.settings.settings_summary.tat'), settings_note=review_coach.settings_note()), menu.notification_menu())


@router.callback_query(F.data.startswith('setlevel:'))
async def cb_setlevel(c: CallbackQuery):
    level = c.data.split(':', 1)[1]
    learner.update_student(c.message.chat.id, level=level)
    learner.update_user_settings(c.message.chat.id, current_level=level)
    await c.answer(tr('bot.settings.cb_setlevel.da_chon', level=level))
    await _safe_edit_message(c.message, tr('bot.settings.cb_setlevel.da_dat_trinh_do_hien_tai', level=level), menu.settings_menu())


@router.callback_query(F.data.startswith('settarget:'))
async def cb_settarget(c: CallbackQuery):
    level = c.data.split(':', 1)[1]
    if level not in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'):
        await c.answer()
        return
    learner.update_student(c.message.chat.id, target_level=level)
    learner.update_user_profile(c.message.chat.id, target_level=level)
    await c.answer(tr('bot.settings.cb_settarget.muc_tieu', level=level))
    await _safe_edit_message(c.message, tr('bot.settings.cb_settarget.trinh_do_muc_tieu', level=level), menu.settings_menu())


@router.callback_query(F.data.startswith('setgoal:'))
async def cb_setgoal(c: CallbackQuery):
    mode = c.data.split(':', 1)[1]
    value = i18n.stored_enum('goal', mode)
    learner.update_student(c.message.chat.id, goal=value)
    learner.update_user_profile(c.message.chat.id, learning_goal=value)
    await c.answer(tr('bot.settings.cb_setgoal.da_cap_nhat_muc_tieu'))
    await _safe_edit_message(c.message, tr('bot.settings.cb_setgoal.muc_tieu_hoc', goal=i18n.enum_label("goal", value)), menu.settings_menu())


@router.callback_query(F.data.startswith('setcorrection:'))
async def cb_setcorrection(c: CallbackQuery):
    mode = c.data.split(':', 1)[1]
    value = i18n.stored_enum('correction', mode)
    learner.update_student(c.message.chat.id, correction_mode=value)
    await c.answer(tr('bot.settings.cb_setcorrection.da_chon_che_do'))
    await _safe_edit_message(c.message, tr('bot.settings.cb_setcorrection.che_do_sua_loi', correction=i18n.enum_label("correction", value)), menu.settings_menu())


@router.callback_query(F.data.startswith('setsupport:'))
async def cb_set_support(c: CallbackQuery):
    value = c.data.split(':', 1)[1]
    labels = {k: v['label'] for k, v in language.MODES.items()}
    if value not in language.MODES:
        value = 'support'
    learner.update_student(c.message.chat.id, language_support=value)
    await c.answer(tr('bot.settings.cb_set_support.da_cap_nhat_cach_ho_tro'))
    await _safe_edit_message(c.message, tr('bot.settings.cb_set_support.cach_ho_tro_ngon_ngu', labels=labels[value], description=language.MODES[value]["description"]), menu.settings_menu())


@router.callback_query(F.data.startswith('setteacher:'))
async def cb_setteacher(c: CallbackQuery):
    key = c.data.split(':', 1)[1]
    labels = {'friendly': 'Friendly Teacher', 'strict': 'Strict Teacher', 'partner': 'Conversation Partner', 'business': 'Work Coach'}
    value = labels.get(key, key)
    learner.update_student(c.message.chat.id, teacher_style=value)
    await c.answer(tr('bot.settings.cb_setteacher.da_chon_giao_vien'))
    await _safe_edit_message(c.message, tr('bot.settings.cb_setteacher.giao_vien_ai_hien_tai', value=value), menu.settings_menu())


@router.callback_query(F.data.startswith('setdaily:'))
async def cb_setdaily(c: CallbackQuery):
    value = max(1, min(10, int(c.data.split(':', 1)[1])))
    learner.update_user_settings(c.message.chat.id, daily_goal=value)
    await c.answer(tr('bot.settings.cb_setdaily.bai_ngay', value=value))
    await _safe_edit_message(c.message, tr('bot.settings.cb_setdaily.muc_tieu_moi_ngay_bai', value=value), menu.settings_menu())


@router.callback_query(F.data.startswith('setnotify:'))
async def cb_setnotify(c: CallbackQuery):
    value = 1 if c.data.split(':', 1)[1] == 'on' else 0
    learner.update_user_settings(c.message.chat.id, notifications_enabled=value)
    await c.answer(tr('bot.settings.cb_setnotify.da_cap_nhat_thong_bao'))
    await _safe_edit_message(c.message, tr('bot.settings.cb_setnotify.thong_bao', value=tr('bot.settings.settings_summary.bat') if value else tr('bot.settings.settings_summary.tat')), menu.settings_menu())


@router.callback_query(F.data.startswith('setaudio:'))
async def cb_setaudio(c: CallbackQuery):
    value = 1 if c.data.split(':', 1)[1] == 'on' else 0
    learner.update_user_settings(c.message.chat.id, auto_play_audio=value)
    await c.answer(tr('bot.settings.cb_setaudio.da_cap_nhat_audio'))
    await _safe_edit_message(c.message, tr('bot.settings.cb_setaudio.tu_phat_audio', value=tr('bot.settings.settings_summary.bat') if value else tr('bot.settings.settings_summary.tat')), menu.settings_menu())


@router.callback_query(F.data.startswith('settranslation:'))
async def cb_settranslation(c: CallbackQuery):
    value = 1 if c.data.split(':', 1)[1] == 'on' else 0
    learner.update_user_settings(c.message.chat.id, show_translation=value)
    await c.answer(tr('bot.settings.cb_settranslation.da_cap_nhat_hien_thi'))
    await _safe_edit_message(c.message, tr('bot.settings.cb_settranslation.ban_dich', value=tr('bot.settings.settings_summary.hien') if value else tr('bot.settings.settings_summary.an')), menu.settings_menu())


@router.callback_query(F.data.startswith('setvoice:'))
async def cb_setvoice(c: CallbackQuery):
    value = c.data.split(':', 1)[1]
    learner.update_user_settings(c.message.chat.id, voice='' if value == 'auto' else value)
    await c.answer(tr('bot.settings.cb_setvoice.da_cap_nhat_giong_doc'))
    await _safe_edit_message(c.message, tr('bot.settings.cb_setvoice.da_dat_che_do_giong_doc'), menu.settings_menu())
