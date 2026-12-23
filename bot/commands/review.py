import asyncio

from appchat import F, Router
from appchat.exceptions import ChatBadRequest, ChatForbiddenError
from appchat.filters import Command
from appchat.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message

from system import config, learner, review_coach as rc
from system.i18n import tr

router = Router()


def _kb(rows):
    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=t, callback_data=d) for t, d in row] for row in rows])


def prompt_kb(item, n):
    return _kb([[(tr('bot.review.prompt_kb.xem_dap_an'), f'rv:show:{item["kind"]}:{item["id"]}:{n}')], [(tr('bot.review.prompt_kb.dung'), 'rv:stop')]])


def rate_kb(item, n):
    base = f'{item["kind"]}:{item["id"]}:{n}'
    return _kb([[(tr('bot.review.rate_kb.tu_lam_dung'), f'rv:ok:{base}')], [(tr('bot.review.rate_kb.gan_dung'), f'rv:hint:{base}'), (tr('bot.grammar.keyboard.chua_nho'), f'rv:no:{base}')]])


def next_kb(n):
    if n >= rc.SESSION_ITEMS:
        return _kb([[(tr('bot.review.next_kb.ket_thuc_phien_on'), f'rv:done:{n}')]])
    return _kb([[(tr('bot.review.next_kb.muc_tiep_theo', n=n, session_items=rc.SESSION_ITEMS), f'rv:next:{n}')], [(tr('bot.review.prompt_kb.dung'), f'rv:done:{n}')]])


def reminder_kb():
    return _kb([[(tr('bot.review.reminder_kb.on_ngay'), 'rv:start')], [(tr('bot.review.reminder_kb.de_sau'), 'rv:later'), (tr('bot.review.reminder_kb.tat_nhac'), 'rv:off')]])


async def _edit(message, text, markup=None):
    try:
        await message.edit_text(text, parse_mode='HTML', reply_markup=markup)
    except ChatBadRequest as exc:
        if 'not modified' not in str(exc).lower():
            await message.answer(text, parse_mode='HTML', reply_markup=markup)


async def _show_next(message, chat_id: int, n: int, edit: bool) -> None:
    items = await asyncio.to_thread(rc.due_items, chat_id, 1)
    if not items:
        text, markup = (rc.done_text(n - 1) if n > 1 else rc.EMPTY_TEXT), None
    else:
        text, markup = rc.prompt_text(items[0], n, rc.SESSION_ITEMS), prompt_kb(items[0], n)
    if edit:
        await _edit(message, text, markup)
    else:
        await message.answer(text, parse_mode='HTML', reply_markup=markup)


@router.message(Command('ontap', 'review'))
async def ontap(m: Message):
    try:
        await _show_next(m, m.chat.id, 1, edit=False)
    except Exception as exc:
        config.logger.exception('[Review] /ontap failed: %s', exc)
        await m.answer(tr('bot.review.ontap.chua_mo_duoc_phien_on_tap'))


@router.callback_query(F.data.startswith('rv:'))
async def cb_review(c: CallbackQuery):
    if not c.message:
        await c.answer()
        return
    chat_id = c.message.chat.id
    parts = (c.data or '').split(':')
    action = parts[1] if len(parts) > 1 else ''
    try:
        if action == 'start':
            await c.answer()
            await _show_next(c.message, chat_id, 1, edit=True)
        elif action == 'next':
            await c.answer()
            n = int(parts[2]) if len(parts) > 2 and parts[2].isdigit() else 0
            if n >= rc.SESSION_ITEMS:
                await _edit(c.message, rc.done_text(n))
            else:
                await _show_next(c.message, chat_id, n + 1, edit=True)
        elif action in ('stop', 'done'):
            await c.answer()
            n = int(parts[2]) if len(parts) > 2 and parts[2].isdigit() else 0
            await _edit(c.message, rc.done_text(n) if n else tr('bot.review.cb_review.da_dung_on_tap_go_ontap'))
        elif action == 'later':
            await c.answer(tr('bot.review.cb_review.hen_ban_luc_khac_nhe'))
            await _edit(c.message, tr('bot.review.cb_review.duoc_hen_ban_luc_khac_go'))
        elif action == 'off':
            await asyncio.to_thread(learner.update_user_settings, chat_id, notifications_enabled=0)
            await c.answer(tr('bot.review.cb_review.da_tat_nhac_on_tap'))
            await _edit(c.message, tr('bot.review.cb_review.da_tat_thong_bao_nhac_on'))
        elif action in ('show', 'ok', 'hint', 'no') and len(parts) == 5 and parts[2] in ('m', 'v') and parts[4].isdigit():
            kind, item_id, n = parts[2], parts[3], int(parts[4])
            item = await asyncio.to_thread(rc.get_item, chat_id, kind, item_id)
            if not item:
                await c.answer(tr('bot.review.cb_review.muc_nay_khong_con_trong_ho'), show_alert=True)
                return
            if action == 'show':
                await c.answer()
                await _edit(c.message, rc.answer_text(item, n, rc.SESSION_ITEMS), rate_kb(item, n))
                return
            saved = await asyncio.to_thread(rc.record_result, chat_id, kind, item_id, action)
            await c.answer(tr('bot.review.cb_review.da_luu_ket_qua') if saved.get('saved') else (tr('bot.review.cb_review.muc_nay_da_duoc_on_roi') if saved.get('already_reviewed') else tr('bot.review.cb_review.chua_luu_duoc')))
            await _edit(c.message, rc.result_text(item, n, rc.SESSION_ITEMS, action, saved), next_kb(n))
        else:
            await c.answer()
    except Exception as exc:
        config.logger.exception('[Review] callback failed: %s', exc)
        try:
            await c.answer(tr('bot.review.cb_review.co_loi_hay_thu_lai'), show_alert=False)
        except Exception:
            pass


async def send_due_reminders(bots, now=None) -> int:
    if not rc.enabled() or not bots or not rc.in_window(now):
        return 0
    sent = 0
    for chat_id in await asyncio.to_thread(rc.candidates, now):
        if sent >= rc.MAX_SENDS_PER_LOOP:
            break
        plan = await asyncio.to_thread(rc.reminder_plan, chat_id, now)
        if not plan:
            continue
        status = 'failed'
        for bot in bots:
            try:
                await bot.send_message(chat_id, rc.reminder_text(plan), parse_mode='HTML', reply_markup=reminder_kb())
                status = 'sent'
                break
            except ChatForbiddenError:
                status = 'blocked'
            except Exception as exc:
                config.logger.info('[Review] reminder to %s failed: %s', chat_id, str(exc)[:200])
        await asyncio.to_thread(rc.mark_reminded, chat_id, plan['total'], status, now)
        if status == 'sent':
            sent += 1
            await asyncio.sleep(0.1)
    if sent:
        config.logger.info('[Review] sent %s review reminder(s)', sent)
    return sent


async def reminder_loop(bots) -> None:
    if not rc.enabled():
        config.logger.info('[Review] reminders are off (REVIEW_REMINDERS=off)')
        return
    config.logger.info('[Review] reminders on | mode=%s | %02d:00 local (UTC%+g) | min due=%s',
                       rc.MODE, rc.REMINDER_HOUR, rc.TZ.utcoffset(None).total_seconds() / 3600, rc.MIN_DUE)
    while True:
        try:
            await send_due_reminders(bots)
        except Exception as exc:
            config.logger.warning('[Review] reminder loop error: %s', exc)
        await asyncio.sleep(rc.LOOP_SECONDS)
