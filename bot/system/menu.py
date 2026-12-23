from system import config
from system.i18n import tr, ltr
from appchat.types import InlineKeyboardButton, InlineKeyboardMarkup, WebAppInfo


import asyncio
import json

_MAIN_MENU_STATE = config.DATA_DIR / 'main_menu_state.json'
_MAIN_MENU_LOCK = asyncio.Lock()

def _load_main_menu_state():
    try:
        if _MAIN_MENU_STATE.exists():
            data = json.loads(_MAIN_MENU_STATE.read_text(encoding='utf-8'))
            return {str(k): int(v) for k, v in data.items()}
    except Exception:
        pass
    return {}

_MAIN_MENU_MESSAGES = _load_main_menu_state()

def _save_main_menu_state():
    try:
        _MAIN_MENU_STATE.parent.mkdir(parents=True, exist_ok=True)
        _MAIN_MENU_STATE.write_text(json.dumps(_MAIN_MENU_MESSAGES, ensure_ascii=False), encoding='utf-8')
    except Exception:
        pass



async def send_main_menu(message, text, vip=False, parse_mode='Markdown'):
    if not message or not message.chat:
        return None
    chat_id = str(message.chat.id)
    async with _MAIN_MENU_LOCK:
        old_id = _MAIN_MENU_MESSAGES.get(chat_id)
        if old_id:
            try:
                await message.bot.delete_message(chat_id=message.chat.id, message_id=old_id)
            except Exception:
                pass
            _MAIN_MENU_MESSAGES.pop(chat_id, None)
            _save_main_menu_state()
        sent = await message.answer(text, reply_markup=main_menu(vip=vip), parse_mode=parse_mode)
        _MAIN_MENU_MESSAGES[chat_id] = sent.message_id
        _save_main_menu_state()
        return sent

async def edit_to_main_menu(message, vip=False, text=ltr('bot.menu.edit_to_main_menu.menu_chinh')):
    if not message or not message.chat:
        return None
    chat_id = str(message.chat.id)
    async with _MAIN_MENU_LOCK:
        old_id = _MAIN_MENU_MESSAGES.get(chat_id)
        if old_id and old_id != message.message_id:
            try:
                await message.bot.delete_message(chat_id=message.chat.id, message_id=old_id)
            except Exception:
                pass
        has_text = bool(getattr(message, 'text', None))
        if has_text:
            try:
                await message.edit_text(text, reply_markup=main_menu(vip=vip), parse_mode='Markdown')
                _MAIN_MENU_MESSAGES[chat_id] = message.message_id
                _save_main_menu_state()
                return message
            except Exception as e:
                if 'message is not modified' in str(e).lower():
                    _MAIN_MENU_MESSAGES[chat_id] = message.message_id
                    _save_main_menu_state()
                    return message
        try:
            await message.bot.delete_message(chat_id=message.chat.id, message_id=message.message_id)
        except Exception:
            pass
        sent = await message.bot.send_message(chat_id=message.chat.id, text=text, reply_markup=main_menu(vip=vip), parse_mode='Markdown')
        _MAIN_MENU_MESSAGES[chat_id] = sent.message_id
        _save_main_menu_state()
        return sent


def _btn(text: str, data: str):
    return InlineKeyboardButton(text=text, callback_data=data)


def main_menu(vip=False):
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.main_menu.hoc_hom_nay'), 'menu:lesson'), _btn(tr('bot.menu.main_menu.luyen_noi'), 'menu:speaking')],
        [_btn(tr('bot.menu.main_menu.tu_vung'), 'menu:vocab'), _btn(tr('bot.menu.main_menu.ngu_phap'), 'menu:grammar')],
        [InlineKeyboardButton(text=tr('bot.menu.main_menu.6000_tu_mindmap'), web_app=WebAppInfo(url=f'{config.WEBAPP_BASE_URL}/webapp/tu6000/'))] if config.WEBAPP_BASE_URL else [_btn(tr('bot.menu.main_menu.6000_tu_mindmap'), 'v6:home')],
        [_btn(tr('bot.menu.main_menu.luyen_nghe'), 'menu:listening'), _btn(tr('bot.menu.main_menu.hoi_thoai_ai'), 'menu:chat')],
        [InlineKeyboardButton(text='🎙️ AI Live · VIP', web_app=WebAppInfo(url=f'{config.WEBAPP_BASE_URL}/webapp/voice'))] if config.WEBAPP_BASE_URL else [_btn('🎙️ AI Live · VIP', 'menu:chat')],
        [InlineKeyboardButton(text=tr('bot.menu.main_menu.phien_dich_giong_noi_live'), web_app=WebAppInfo(url=f'{config.WEBAPP_BASE_URL}/webapp/translator'))] if config.WEBAPP_BASE_URL and vip else [_btn(tr('bot.menu.main_menu.phien_dich_live_vip'), 'vip:plans')],
        [InlineKeyboardButton(text=tr('bot.menu.main_menu.gap_giao_vien'), web_app=WebAppInfo(url=f'{config.WEBAPP_BASE_URL}/webapp/vip?teacher=1'))] if config.WEBAPP_BASE_URL and vip else [_btn(tr('bot.menu.main_menu.gap_giao_vien_vip'), 'vip:plans')],
        [InlineKeyboardButton(text=tr('bot.menu.main_menu.tao_bai_hinh_anh'), web_app=WebAppInfo(url=f'{config.WEBAPP_BASE_URL}/webapp/taobai'))] if config.WEBAPP_BASE_URL else [],
        [_btn('📝 Quiz', 'menu:quiz'), _btn(tr('bot.menu.main_menu.luyen_viet'), 'menu:writing')],
        [_btn(tr('bot.menu.main_menu.tien_do'), 'menu:progress'), _btn(tr('bot.menu.main_menu.ho_so_cai_dat'), 'menu:settings')],
        [_btn(tr('bot.menu.main_menu.nang_cap_vip'), 'menu:vip')],
    ])


def listening_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.listening_menu.bai_nghe_moi'), 'listening:new'), _btn(tr('bot.menu.listening_menu.chon_level'), 'listening:level')],
        [_btn(tr('bot.menu.listening_menu.thong_ke_nghe'), 'listening:stats')],
        [_btn(tr('bot.menu.listening_menu.quay_lai'), 'menu:home')],
    ])


def writing_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.writing_menu.doan_van'), 'writing:new:paragraph'), _btn('📧 Email', 'writing:new:email')],
        [_btn(tr('bot.menu.writing_menu.neu_quan_diem'), 'writing:new:opinion'), _btn(tr('bot.menu.writing_menu.ke_chuyen'), 'writing:new:story')],
        [_btn(tr('bot.menu.writing_menu.viet_thuc_te'), 'writing:new:practical')],
        [_btn(tr('bot.menu.writing_menu.thong_ke'), 'writing:stats'), _btn('🎯 Level', 'writing:level')],
        [_btn(tr('bot.menu.listening_menu.quay_lai'), 'menu:home')],
    ])


def speaking_menu(vip=False):
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.speaking_menu.bai_noi_moi'), 'speak:new:free'), _btn(tr('bot.menu.speaking_menu.tu_do'), 'speak:free')],
        [InlineKeyboardButton(text=tr('bot.menu.main_menu.gap_giao_vien'), web_app=WebAppInfo(url=f'{config.WEBAPP_BASE_URL}/webapp/vip?teacher=1'))] if config.WEBAPP_BASE_URL and vip else [_btn(tr('bot.menu.main_menu.gap_giao_vien_vip'), 'vip:plans')],
        [_btn(tr('bot.menu.speaking_menu.phat_am'), 'speak:pronunciation'), _btn(tr('bot.menu.speaking_menu.mo_ta_hinh_anh'), 'speak:picture')],
        [_btn(tr('bot.menu.speaking_menu.dong_vai'), 'menu:roleplay'), _btn(tr('bot.menu.speaking_menu.thong_ke_noi'), 'speak:stats')],
        [_btn(tr('bot.menu.speaking_menu.huong_dan_bang_tieng_viet'), 'speak:vnhelp')],
        [_btn(tr('bot.menu.listening_menu.quay_lai'), 'menu:home')],
    ])


def chat_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.chat_menu.bat_dau_tiep_tuc'), 'chat:start'), _btn(tr('bot.menu.chat_menu.chu_de_moi'), 'chat:new')],
        [_btn(tr('bot.menu.chat_menu.goi_y_noi'), 'chat:prompt'), _btn(tr('bot.menu.chat_menu.nghe_cau_cuoi'), 'chat:tts')],
        [_btn(tr('bot.menu.chat_menu.xoa_phien_hien_tai'), 'chat:clear')],
        [_btn(tr('bot.menu.chat_menu.hoi_thoai_tinh_huong'), 'menu:roleplay')],
        [_btn(tr('bot.menu.chat_menu.menu_chinh'), 'menu:home')],
    ])

def vocab_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.vocab_menu.lo_trinh_6000_tu'), 'v6:home'), _btn(tr('bot.menu.vocab_menu.hoc_6000_tu_hom_nay'), 'v6:start')],
        [_btn(tr('bot.menu.vocab_menu.hoc_tu_moi'), 'vocab:new'), _btn(tr('bot.menu.vocab_menu.on_tu_da_hoc'), 'vocab:review')],
        [_btn(tr('bot.menu.vocab_menu.tu_hay_quen'), 'vocab:weak'), _btn(tr('bot.menu.vocab_menu.kho_tu_vung'), 'vocab:stats')],
        [_btn(tr('bot.menu.vocab_menu.doi_song'), 'vocab:topic:daily'), _btn('💼 Business', 'vocab:topic:business')],
        [_btn('✈️ Travel', 'vocab:topic:travel'), _btn('🍔 Restaurant', 'vocab:topic:restaurant')],
        [_btn(tr('bot.menu.listening_menu.quay_lai'), 'menu:home')],
    ])


def grammar_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.grammar_menu.co_ban'), 'grammar:basic'), _btn(tr('bot.menu.grammar_menu.cac_thi'), 'grammar:tenses')],
        [_btn(tr('bot.menu.grammar_menu.cau_hoi'), 'grammar:questions'), _btn(tr('bot.menu.grammar_menu.cau_dieu_kien'), 'grammar:conditionals')],
        [_btn(tr('bot.menu.grammar_menu.gioi_tu'), 'grammar:prepositions'), _btn(tr('bot.menu.grammar_menu.cau_giao_tiep'), 'grammar:conversation')],
        [_btn(tr('bot.menu.grammar_menu.loi_toi_hay_mac'), 'grammar:weak')],
        [_btn(tr('bot.menu.grammar_menu.chu_diem_moi'), 'grammar:new'), _btn(tr('bot.menu.grammar_menu.on_ngu_phap'), 'grammar:review')],
        [_btn(tr('bot.menu.writing_menu.thong_ke'), 'grammar:stats')],
        [_btn(tr('bot.menu.listening_menu.quay_lai'), 'menu:home')],
    ])


def roleplay_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.roleplay_menu.chon_dia_diem'), 'roleplay:places:0'), _btn(tr('bot.menu.roleplay_menu.dia_diem_ngau_nhien'), 'roleplay:random')],
        [_btn(tr('bot.menu.roleplay_menu.loc_theo_khu_vuc'), 'roleplay:groups')],
        [_btn(tr('bot.menu.listening_menu.quay_lai'), 'menu:home')],
    ])


def quiz_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.main_menu.tu_vung'), 'quiz:vocab'), _btn(tr('bot.menu.main_menu.ngu_phap'), 'quiz:grammar')],
        [_btn(tr('bot.menu.quiz_menu.nghe_hieu'), 'quiz:listening'), _btn(tr('bot.menu.quiz_menu.nhin_hinh_doan_tu'), 'quiz:picture')],
        [_btn('🎤 Speaking Quiz', 'quiz:speaking'), _btn(tr('bot.menu.quiz_menu.tong_hop'), 'quiz:mixed')],
        [_btn(tr('bot.menu.listening_menu.quay_lai'), 'menu:home')],
    ])


def settings_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.settings_menu.trinh_do'), 'settings:level'), _btn(tr('bot.menu.settings_menu.trinh_do_muc_tieu'), 'settings:target')],
        [_btn(tr('bot.menu.settings_menu.muc_tieu_hoc'), 'settings:goal')],
        [_btn(tr('bot.menu.settings_menu.che_do_sua_loi'), 'settings:correction'), _btn(tr('bot.menu.settings_menu.giong_doc'), 'settings:voice')],
        [_btn(tr('bot.menu.settings_menu.ngon_ngu_giai_thich'), 'settings:language'), _btn(tr('bot.menu.settings_menu.phong_cach_giao_vien'), 'settings:teacher')],
        [_btn(tr('bot.menu.settings_menu.muc_tieu_moi_ngay'), 'settings:daily'), _btn(tr('bot.menu.settings_menu.thong_bao'), 'settings:notifications')],
        [_btn(tr('bot.menu.settings_menu.audio_ban_dich'), 'settings:audio'), _btn(tr('bot.menu.settings_menu.ho_so_hoc_vien'), 'settings:profile')],
        [InlineKeyboardButton(text=tr('bot.menu.settings_menu.quan_ly_api_key'), web_app=WebAppInfo(url=f'{config.WEBAPP_BASE_URL}/webapp/api-key'))] if config.WEBAPP_BASE_URL else [],
        [_btn(tr('bot.menu.listening_menu.quay_lai'), 'menu:home')],
    ])


def profile_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.profile_menu.cai_dat'), 'settings:overview')],
        [_btn(tr('bot.menu.main_menu.tien_do'), 'menu:progress'), _btn(tr('bot.menu.chat_menu.menu_chinh'), 'menu:home')],
    ])


def daily_goal_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.daily_goal_menu.1_bai'), 'setdaily:1'), _btn(tr('bot.menu.daily_goal_menu.2_bai'), 'setdaily:2'), _btn(tr('bot.menu.daily_goal_menu.3_bai'), 'setdaily:3')],
        [_btn(tr('bot.menu.daily_goal_menu.5_bai'), 'setdaily:5'), _btn(tr('bot.menu.daily_goal_menu.10_bai'), 'setdaily:10')],
        [_btn(tr('bot.menu.daily_goal_menu.cai_dat'), 'menu:settings')],
    ])


def notification_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.notification_menu.bat'), 'setnotify:on'), _btn(tr('bot.menu.notification_menu.tat'), 'setnotify:off')],
        [_btn(tr('bot.menu.daily_goal_menu.cai_dat'), 'menu:settings')],
    ])


def audio_settings_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn('🔊 Audio ON', 'setaudio:on'), _btn('🔇 Audio OFF', 'setaudio:off')],
        [_btn(tr('bot.menu.audio_settings_menu.hien_ban_dich'), 'settranslation:on'), _btn(tr('bot.menu.audio_settings_menu.an_ban_dich'), 'settranslation:off')],
        [_btn(tr('bot.menu.daily_goal_menu.cai_dat'), 'menu:settings')],
    ])


def voice_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.voice_menu.tu_dong_luan_phien'), 'setvoice:auto')],
        [_btn(tr('bot.menu.daily_goal_menu.cai_dat'), 'menu:settings')],
    ])

def level_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn('A1 – Beginner', 'setlevel:A1'), _btn('A2 – Elementary', 'setlevel:A2')],
        [_btn('B1 – Intermediate', 'setlevel:B1'), _btn('B2 – Upper Intermediate', 'setlevel:B2')],
        [_btn('C1 – Advanced', 'setlevel:C1'), _btn('C2 – Proficient', 'setlevel:C2')],
        [_btn(tr('bot.menu.daily_goal_menu.cai_dat'), 'menu:settings')],
    ])


def target_level_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn('A2', 'settarget:A2'), _btn('B1', 'settarget:B1'), _btn('B2', 'settarget:B2')],
        [_btn('C1', 'settarget:C1'), _btn('C2', 'settarget:C2')],
        [_btn(tr('bot.menu.daily_goal_menu.cai_dat'), 'menu:settings')],
    ])


def goal_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.goal_menu.giao_tiep'), 'setgoal:conversation'), _btn(tr('bot.menu.goal_menu.cong_viec'), 'setgoal:business')],
        [_btn(tr('bot.menu.goal_menu.du_lich'), 'setgoal:travel')],
        [_btn(tr('bot.menu.goal_menu.tu_tin_noi_chuyen'), 'setgoal:fluency'), _btn(tr('bot.menu.goal_menu.hoc_toan_dien'), 'setgoal:general')],
        [_btn(tr('bot.menu.daily_goal_menu.cai_dat'), 'menu:settings')],
    ])


def correction_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.correction_menu.nhe_nhang'), 'setcorrection:gentle'), _btn(tr('bot.menu.correction_menu.giao_vien'), 'setcorrection:teacher')],
        [_btn(tr('bot.menu.correction_menu.sua_ky'), 'setcorrection:strict'), _btn(tr('bot.menu.correction_menu.khong_sua_khi_noi'), 'setcorrection:conversation')],
        [_btn(tr('bot.menu.daily_goal_menu.cai_dat'), 'menu:settings')],
    ])


def language_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.language_menu.ho_tro_nhieu'), 'setsupport:support')],
        [_btn(tr('bot.menu.language_menu.can_bang'), 'setsupport:balanced')],
        [_btn('🇪🇸 Immersion', 'setsupport:immersion')],
        [_btn(tr('bot.menu.daily_goal_menu.cai_dat'), 'menu:settings')],
    ])


def teacher_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn('👩 Friendly Teacher', 'setteacher:friendly')],
        [_btn('👨 Strict Teacher', 'setteacher:strict')],
        [_btn('🎙️ Conversation Partner', 'setteacher:partner')],
        [_btn('💼 Work Coach', 'setteacher:business')],
        [_btn(tr('bot.menu.daily_goal_menu.cai_dat'), 'menu:settings')],
    ])


def back_home():
    return InlineKeyboardMarkup(inline_keyboard=[[_btn(tr('bot.menu.chat_menu.menu_chinh'), 'menu:home')]])


def lesson_actions():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.lesson_actions.hoc_mot_bai_khac'), 'lesson:new')],
        [_btn(tr('bot.menu.chat_menu.menu_chinh'), 'lesson:home')],
    ])


def vip_menu():
    return InlineKeyboardMarkup(inline_keyboard=[
        [_btn(tr('bot.menu.vip_menu.cac_goi_vip'), 'vip:plans')],
        [_btn(tr('bot.menu.vip_menu.goi_hien_tai'), 'vip:status')],
        [_btn(tr('bot.menu.vip_menu.don_gan_nhat'), 'vip:last')],
        [_btn(tr('bot.menu.chat_menu.menu_chinh'), 'menu:home')],
    ])
