from appchat.types import InlineKeyboardButton, InlineKeyboardMarkup
from .common import *
from system import language, voice_coach, tts, config, i18n
from system.situations import GROUPS, PLACE_CATALOG, all_places, places_by_group, place, group_name, situation_title

router = Router()
learner.init_db()

PAGE_SIZE = 10


def _group_keyboard():
    rows = []
    items = list(GROUPS.items())
    for offset in range(0, len(items), 2):
        row = []
        for key, (icon, _) in items[offset:offset + 2]:
            row.append(InlineKeyboardButton(text=f'{icon} {group_name(key)}'[:32], callback_data=f'roleplay:g:{key}:0'))
        rows.append(row)
    rows.append([InlineKeyboardButton(text=tr('bot.roleplay.group_keyboard.tat_ca_dia_diem'), callback_data='roleplay:places:0')])
    rows.append([InlineKeyboardButton(text=tr('bot.menu.listening_menu.quay_lai'), callback_data='menu:roleplay')])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def _place_keyboard(page: int = 0, group_key: str | None = None):
    places = places_by_group(group_key) if group_key else all_places()
    pages = max(1, (len(places) + PAGE_SIZE - 1) // PAGE_SIZE)
    page = max(0, min(page, pages - 1))
    start = page * PAGE_SIZE
    rows = []
    for offset in range(start, min(start + PAGE_SIZE, len(places)), 2):
        row = []
        for p in places[offset:offset + 2]:
            row.append(InlineKeyboardButton(text=f"{p['icon']} {p['name'].title()}"[:32], callback_data=f"roleplay:p:{p['place_id']}:0"))
        rows.append(row)
    nav = []
    prefix = f'roleplay:g:{group_key}:' if group_key else 'roleplay:places:'
    if page > 0:
        nav.append(InlineKeyboardButton(text=tr('bot.roleplay.place_keyboard.truoc'), callback_data=prefix + str(page - 1)))
    if page < pages - 1:
        nav.append(InlineKeyboardButton(text=tr('bot.roleplay.place_keyboard.sau'), callback_data=prefix + str(page + 1)))
    if nav:
        rows.append(nav)
    rows.append([InlineKeyboardButton(text=tr('bot.menu.roleplay_menu.loc_theo_khu_vuc'), callback_data='roleplay:groups')])
    rows.append([InlineKeyboardButton(text=tr('bot.roleplay.place_keyboard.hoi_thoai'), callback_data='menu:roleplay')])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def _situation_keyboard(place_id: str, page: int = 0):
    p = place(place_id) or next(iter(PLACE_CATALOG.values()))
    items = p['situations']
    pages = max(1, (len(items) + 6 - 1) // 6)
    page = max(0, min(page, pages - 1))
    start = page * 6
    rows = []
    for idx in range(start, min(start + 6, len(items)), 2):
        row = []
        for j in range(idx, min(idx + 2, len(items))):
            row.append(InlineKeyboardButton(text=situation_title(items[j])[:32], callback_data=f"roleplay:s:{place_id}:{j}"))
        rows.append(row)
    nav = []
    if page > 0:
        nav.append(InlineKeyboardButton(text=tr('bot.roleplay.place_keyboard.truoc'), callback_data=f'roleplay:p:{place_id}:{page-1}'))
    if page < pages - 1:
        nav.append(InlineKeyboardButton(text=tr('bot.roleplay.place_keyboard.sau'), callback_data=f'roleplay:p:{place_id}:{page+1}'))
    if nav:
        rows.append(nav)
    rows.append([InlineKeyboardButton(text=tr('bot.roleplay.situation_keyboard.doi_dia_diem'), callback_data='roleplay:places:0')])
    return InlineKeyboardMarkup(inline_keyboard=rows)


async def _show_places(c, page=0, group_key=None):
    title = tr('bot.roleplay.show_places.chon_dia_diem')
    if group_key:
        icon = GROUPS[group_key][0]
        title += f'\n{icon} <b>{html.escape(group_name(group_key))}</b>'
    title += ('\n\n' + tr('bot.roleplay.show_places.day_la_dia_diem_dien_ra'))
    await c.message.edit_text(title, reply_markup=_place_keyboard(page, group_key), parse_mode='HTML')


@router.callback_query(F.data == 'roleplay:groups')
async def cb_roleplay_groups(c: CallbackQuery):
    await c.answer()
    if c.message:
        await c.message.edit_text(tr('bot.roleplay.cb_roleplay_groups.loc_dia_diem_theo_khu_vuc'), reply_markup=_group_keyboard(), parse_mode='HTML')


@router.callback_query(F.data.startswith('roleplay:places:'))
async def cb_roleplay_places(c: CallbackQuery):
    await c.answer()
    if c.message:
        page_num = int(c.data.split(':')[-1]) if c.data.split(':')[-1].isdigit() else 0
        await _show_places(c, page_num)


@router.callback_query(F.data.startswith('roleplay:g:'))
async def cb_roleplay_group(c: CallbackQuery):
    await c.answer()
    if not c.message:
        return
    parts = c.data.split(':')
    group_key = parts[2] if len(parts) > 2 else 'daily'
    page_num = int(parts[3]) if len(parts) > 3 and parts[3].isdigit() else 0
    if group_key not in GROUPS:
        group_key = 'daily'
    await _show_places(c, page_num, group_key)


@router.callback_query(F.data.startswith('roleplay:p:'))
async def cb_roleplay_place_page(c: CallbackQuery):
    await c.answer()
    if not c.message:
        return
    parts = c.data.split(':')
    place_id = parts[2] if len(parts) > 2 else ''
    page_num = int(parts[3]) if len(parts) > 3 and parts[3].isdigit() else 0
    p = place(place_id)
    if not p:
        await _show_places(c, 0)
        return
    await c.message.edit_text(
        tr('bot.roleplay.cb_roleplay_place_page.chon_mot_trong_20_tinh_huong', icon=p['icon'], name=html.escape(p['name'].title())),
        reply_markup=_situation_keyboard(place_id, page_num), parse_mode='HTML')


@router.callback_query(F.data.startswith('roleplay:random'))
async def cb_roleplay_random(c: CallbackQuery):
    await c.answer()
    if not c.message:
        return
    import random
    p = random.SystemRandom().choice(all_places())
    item = random.SystemRandom().choice(p['situations'])
    await _start_roleplay(c, p, item)


async def _start_roleplay(c: CallbackQuery, p: dict, item: dict):
    if not await require_vip(c, 'roleplay'):
        return
    student = learner.get_student(c.message.chat.id)
    scenario = situation_title(item)
    prompt_en = f"You are in a {p['name']} situation: {situation_title(item, 'en')}. Respond naturally to the other person and keep the conversation moving."
    content_hash = learner._speaking_hash(student['level'], 'roleplay', f"{p['name']} — {scenario}", prompt_en)
    challenge = learner.get_speaking_challenge_by_hash(content_hash)
    if not challenge:
        challenge = learner.create_speaking_challenge(
            student['level'], 'roleplay', f"{p['name']} — {scenario}", prompt_en,
            tr('bot.roleplay.start_roleplay.ban_dang_dong_vai_trong_tinh', scenario=scenario, name=p['name']),
            [], [], '',
        )
    if challenge:
        learner.start_speaking_session(c.message.chat.id, challenge, mode='roleplay')
    else:
        learner.start_speaking_session(c.message.chat.id, None, mode='roleplay', title=scenario)
    await c.message.edit_text(
        tr('bot.roleplay.start_roleplay.roleplay_dia_diem_tinh_huong_toi', icon=html.escape(p['icon'] + ' ' + p['name'].title()), scenario=html.escape(scenario), roleplay_prompt=html.escape(language.roleplay_prompt(student)), name=html.escape(p['name'])),
        reply_markup=_situation_keyboard(p['place_id'], 0), parse_mode='HTML')
    try:
        guide = voice_coach.roleplay_guidance(situation_title(item, i18n.support()), student)
        wav, _ = await asyncio.to_thread(tts.synthesize_support, guide)
        pth = Path(config.TEMP_DIR) / f'roleplay_vi_{c.message.chat.id}_{int(time.time())}.wav'
        pth.write_bytes(wav)
        await c.message.answer_voice(FSInputFile(pth), caption=tr('bot.roleplay.start_roleplay.huong_dan_truoc_khi_bat_dau'))
        pth.unlink(missing_ok=True)
    except Exception as e:
        config.logger.warning('[VoiceCoach] roleplay guidance audio failed: %s', e)


@router.callback_query(F.data.startswith('roleplay:s:'))
async def cb_roleplay_situation(c: CallbackQuery):
    parts = c.data.split(':')
    place_id = parts[2] if len(parts) > 2 else ''
    try:
        idx = int(parts[3])
    except Exception:
        idx = 0
    p = place(place_id)
    if not p:
        await c.answer(tr('bot.roleplay.cb_roleplay_situation.khong_tim_thay_dia_diem'))
        return
    idx = max(0, min(idx, len(p['situations']) - 1))
    await c.answer()
    await _start_roleplay(c, p, p['situations'][idx])


@router.message(Command('roleplay'))
async def roleplay_cmd(m: Message):
    if not billing.feature_allowed(m.chat.id, 'roleplay'):
        await m.answer(tr('bot.roleplay.roleplay_cmd.hoi_thoai_tinh_huong_la_tinh'), reply_markup=menu.vip_menu())
        return
    await m.answer(
        tr('bot.roleplay.roleplay_cmd.hoi_thoai_tinh_huong_chon_dia'),
        reply_markup=menu.roleplay_menu(), parse_mode='HTML')
