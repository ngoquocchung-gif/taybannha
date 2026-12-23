import asyncio, time, html
from pathlib import Path
from appchat import Router, F
from appchat.filters import Command, CommandStart
from appchat.types import Message, CallbackQuery, BufferedInputFile, FSInputFile, InlineKeyboardMarkup, InlineKeyboardButton, WebAppInfo
from appchat.exceptions import ChatBadRequest
from system import ai, config, learner, image, tts, menu, billing, i18n, product
from system.i18n import tr, ltr


def home_text(s):
    return (
        tr('bot.common.home_text.english_coach_ai_tro_ly_hoc', level=s['level'], target_level=s['target_level'])
    )


def help_text():
    return (
        tr('bot.common.help_text.english_coach_ai_huong_dan_su')
    )


def menu_text(kind):
    return {
        'speaking': tr('bot.common.menu_text.luyen_noi_chon_cach_ban_muon'),
        'vocab': tr('bot.common.menu_text.tu_vung_hoc_tu_moi_on'),
        'grammar': tr('bot.common.menu_text.ngu_phap_chon_nhom_ngu_phap'),
        'listening': tr('bot.common.menu_text.luyen_nghe_nghe_tieng_anh_hieu'),
        'roleplay': tr('bot.common.menu_text.hoi_thoai_tinh_huong_chon_mot'),
        'quiz': tr('bot.common.menu_text.quiz_chon_loai_bai_kiem_tra'),
        'settings': tr('bot.common.menu_text.ho_so_cai_dat_chon_muc'),
    }.get(kind, f'**{product.NAME}**')


async def safe_edit_message(message, text, markup=None):
    if not message:
        return False
    try:
        await message.edit_text(text, reply_markup=markup, parse_mode='Markdown')
        return True
    except ChatBadRequest as e:
        if 'message is not modified' in str(e).lower():
            config.logger.debug('menu edit skipped: message is not modified')
            return False
        raise


async def edit_callback(c: CallbackQuery, text, markup=None):
    await c.answer()
    if not c.message:
        return
    try:
        await safe_edit_message(c.message, text, markup)
    except Exception as e:
        config.logger.debug('menu edit fallback: %s', e)
        await c.message.answer(text, reply_markup=markup, parse_mode='Markdown')

async def require_vip(c, feature='vip'):
    chat_id = c.message.chat.id if getattr(c, 'message', None) else None
    if chat_id and billing.feature_allowed(chat_id, feature):
        return True
    label = billing.feature_label(feature)
    text = (
        tr('bot.common.require_vip.tinh_nang_nay_danh_cho_thanh', label=html.escape(label))
    )
    try:
        await c.answer(tr('bot.common.require_vip.tinh_nang_vip'), show_alert=True)
    except Exception:
        pass
    if getattr(c, 'message', None):
        await c.message.answer(text, reply_markup=menu.vip_menu(), parse_mode='HTML')
    return False

def vip_status_text(chat_id):
    q=billing.quota_status(chat_id)
    if q['vip']:
        s=q['subscription']
        return tr('bot.common.vip_status_text.vip_con_ngay', name=s['name'], value=max(0,int(s['expires_at']-time.time())//86400))
    return tr('bot.common.vip_status_text.free_ai_luot_con_lai', remaining=q['remaining'], limit=q['limit'])


_home_text = home_text
_menu_text = menu_text
_safe_edit_message = safe_edit_message
_edit = edit_callback

def profile_name(account):
    name = config.LOCAL_USER_NAME or account.get('display_name') or ''
    return tr('bot.home.profile.chua_dat') if name in ('', 'Bạn') else name


__all__ = ['i18n','tr','ltr','asyncio','time','html','Path','Router','F','Command','CommandStart','Message','CallbackQuery','BufferedInputFile','FSInputFile','ChatBadRequest','ai','config','learner','image','tts','menu','billing','home_text','profile_name','help_text','menu_text','safe_edit_message','edit_callback','_home_text','_menu_text','_safe_edit_message','_edit','require_vip','vip_status_text']
