import asyncio
from appchat.exceptions import ChatBadRequest
from appchat.types import InlineKeyboardButton, InlineKeyboardMarkup
from .common import *
from system import language

router = Router()
learner.init_db()


def _norm(value):
    return ' '.join(str(value or '').strip().lower().split())


def _escape(value):
    return html.escape(str(value or '').strip())


def _vocab_card(v, title=ltr('bot.vocab.vocab_card.tu_vung')):
    status = {'learning': tr('bot.grammar.card.dang_hoc'), 'familiar': tr('bot.vocab.vocab_card.da_nho'), 'weak': tr('bot.vocab.vocab_card.hay_quen')}.get(v.get('status'), tr('bot.grammar.card.dang_hoc'))
    return (
        f"<b>{title}</b>\n\n"
        f"📌 <b>{_escape(v.get('word'))}</b>\n"
        f"💬 {_escape(v.get('meaning'))}\n"
        f"🔊 {_escape(v.get('pronunciation')) or '—'}\n"
        f"💬 {_escape(v.get('example')) or '—'}\n"
        f"📈 {status} · ✅ {int(v.get('correct') or 0)} · ❌ {int(v.get('wrong') or 0)}"
    )


async def _safe_edit(message, text, reply_markup=None):
    try:
        return await message.edit_text(text, parse_mode='HTML', reply_markup=reply_markup)
    except ChatBadRequest as e:
        if 'message is not modified' in str(e).lower():
            return message
        raise


def _card_keyboard(token, include_answer=False):
    rows = [[InlineKeyboardButton(text=tr('bot.vocab.card_keyboard.nghe_phat_am'), callback_data=f'vocab:audio:{token}')]]
    if include_answer:
        rows.append([
            InlineKeyboardButton(text=tr('bot.vocab.card_keyboard.nho'), callback_data=f'vocab:answer:{token}:1'),
            InlineKeyboardButton(text=tr('bot.vocab.card_keyboard.quen'), callback_data=f'vocab:answer:{token}:0'),
        ])
    rows.append([
        InlineKeyboardButton(text=tr('bot.vocab.card_keyboard.tu_tiep_theo'), callback_data='vocab:review'),
        InlineKeyboardButton(text=tr('bot.vocab.card_keyboard.tu_moi'), callback_data='vocab:new'),
    ])
    rows.append([InlineKeyboardButton(text=tr('bot.vocab.card_keyboard.kho_tu_vung'), callback_data='menu:vocab')])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def _generate_new(chat_id, topic):
    s = learner.get_student(chat_id)
    known = learner.vocab_words(chat_id, limit=700)
    known_text = ', '.join(known) if known else tr('bot.vocab.generate_new.chua_co_tu_nao')
    ctx = language.language_context(s)
    S = 'simple Spanish' if language.support_is_target(ctx) else ctx['support_name_en']
    prompt = f'''Create a vocabulary learning set for {language.learner_phrase(ctx)} at CEFR {s['level']} about {topic}.
{language.vocab_prompt(s)}
The learner already knows these vocabulary items. DO NOT return any of them, including obvious capitalization or singular/plural duplicates:
{known_text}

Return ONE JSON OBJECT with key "candidates". "candidates" must contain 6 distinct NEW candidates, ranked from best to worst.
Each candidate must contain exactly: word, meaning_vi (meaning in {S}; historical key name), pronunciation_hint (IPA, never spelled with {S} letters), example, mini_quiz.
Rules: common natural English, appropriate to the level, useful in real communication, no proper names, no obscure words, no duplicates, and do not return anything from the excluded list.
Do not return Markdown.'''
    data = ai.generate_json(prompt)
    candidates = data.get('candidates') if isinstance(data, dict) else data
    if isinstance(candidates, dict):
        candidates = [candidates]
    if not isinstance(candidates, list):
        raise ValueError(tr('bot.vocab.generate_new.ai_khong_tra_danh_sach_ung'))
    known_set = {_norm(x) for x in known}
    for item in candidates:
        if not isinstance(item, dict):
            continue
        word = _norm(item.get('word'))
        if not word or word in known_set:
            continue
        meaning = str(item.get('meaning_vi') or '').strip()
        if not meaning:
            continue
        item['word'] = word
        item['meaning_vi'] = meaning
        return item
    raise ValueError(tr('bot.vocab.generate_new.ai_khong_tim_duoc_tu_moi'))


async def _show_new(message, topic):
    d = await asyncio.to_thread(_generate_new, message.chat.id, topic)
    word = _norm(d.get('word'))
    if not word or learner.get_vocab(message.chat.id, word):
        raise ValueError(tr('bot.vocab.show_new.tu_vua_chon_da_ton_tai'))
    learner.add_vocab(
        message.chat.id, word, d.get('meaning_vi', ''),
        pronunciation=d.get('pronunciation_hint', ''),
        example=d.get('example', ''), quiz=d.get('mini_quiz', ''), topic=topic,
    )
    v = learner.get_vocab(message.chat.id, word)
    await _safe_edit(message, _vocab_card(v, tr('bot.vocab.show_new.tu_moi')), _card_keyboard(v['audio_token']))


@router.callback_query(F.data.startswith('vocab:'))
async def cb_vocab_action(c: CallbackQuery):
    action = c.data.split(':', 1)[1]
    if not c.message:
        await c.answer()
        return
    try:
        if action == 'stats':
            s = learner.vocab_stats(c.message.chat.id)
            await c.answer()
            await _safe_edit(
                c.message,
                tr('bot.vocab.cb_vocab_action.kho_tu_vung_ca_nhan_tong', total=s['total'], learning=s['learning'], familiar=s['familiar'], weak=s['weak'], due=s['due']),
                menu.vocab_menu())
            return

        if action == 'review':
            rows = learner.vocab_due(c.message.chat.id, 1)
            if not rows:
                rows = learner.vocab_weak(c.message.chat.id, 1)
            await c.answer()
            if not rows:
                await _safe_edit(c.message, tr('bot.vocab.cb_vocab_action.chua_co_tu_nao_can_on'), menu.vocab_menu())
                return
            v = rows[0]
            quiz = v.get('quiz') or tr('bot.vocab.cb_vocab_action.hay_noi_nghia_cua_tu_nay')
            await _safe_edit(c.message, _vocab_card(v, tr('bot.vocab.cb_vocab_action.on_tu')), _card_keyboard(v['audio_token'], include_answer=True))
            await c.message.answer(tr('bot.vocab.cb_vocab_action.kiem_tra', escape=_escape(quiz)), parse_mode='HTML')
            return

        if action == 'weak':
            rows = learner.vocab_weak(c.message.chat.id, 5)
            await c.answer()
            if not rows:
                await _safe_edit(c.message, tr('bot.vocab.cb_vocab_action.ban_chua_co_nhom_tu_hay'), menu.vocab_menu())
                return
            lines = [tr('bot.vocab.cb_vocab_action.tu_hay_quen'), '', tr('bot.vocab.cb_vocab_action.nhung_tu_co_nhieu_loi_nhat')]
            for i, v in enumerate(rows, 1):
                lines.append(f"{i}. <b>{_escape(v['word'])}</b> — {_escape(v['meaning'])} · ❌ {v['wrong']}")
            v = rows[0]
            await _safe_edit(c.message, '\n'.join(lines), _card_keyboard(v['audio_token'], include_answer=True))
            return

        if action.startswith('audio:'):
            token = action.split(':', 1)[1]
            v = learner.get_vocab_by_token(c.message.chat.id, token)
            if not v:
                await c.answer(tr('bot.vocab.cb_vocab_action.khong_tim_thay_tu_nay'), show_alert=True); return
            await c.answer(tr('bot.vocab.cb_vocab_action.dang_tao_phat_am'))
            text = f"{v['word']}. {v.get('example') or ''}".strip()
            wav, voice = await asyncio.to_thread(tts.synthesize, text, 'en-US')
            await c.message.answer_audio(BufferedInputFile(wav, filename=f"vocab_{v['word'].replace(' ','_')}.wav"), caption=f"🔊 {v['word']} · voice {voice}")
            return

        if action.startswith('answer:'):
            _, token, result = action.split(':', 2)
            v = learner.get_vocab_by_token(c.message.chat.id, token)
            if not v:
                await c.answer(tr('bot.vocab.cb_vocab_action.tu_nay_khong_con_trong_kho'), show_alert=True); return
            updated = learner.record_vocab_result(c.message.chat.id, v['word'], result == '1')
            await c.answer(tr('bot.grammar.cb_grammar_action.tot_lich_on_da_duoc_cap') if result == '1' else tr('bot.vocab.cb_vocab_action.khong_sao_tu_nay_se_duoc'))
            if updated:
                await _safe_edit(c.message, _vocab_card(updated, tr('bot.grammar.cb_grammar_action.ket_qua_on_tap')), _card_keyboard(updated['audio_token'], include_answer=True))
            return

        topic = {'new': 'everyday English', 'topic:daily': 'daily life', 'topic:business': 'business English', 'topic:travel': 'travel English', 'topic:restaurant': 'restaurant English'}.get(action, 'everyday English')
        await c.answer(tr('bot.vocab.cb_vocab_action.dang_chon_mot_tu_moi_chua'))
        await _show_new(c.message, topic)
    except Exception as e:
        config.logger.exception('[Vocabulary] callback failed: %s', e)
        try:
            await c.answer()
        except Exception:
            pass


@router.message(Command('vocab'))
async def vocab_cmd(m: Message):
    try:
        status = await m.answer(tr('bot.vocab.vocab_cmd.dang_chon_mot_tu_moi_chua'))
        await _show_new(status, 'everyday English')
    except Exception as e:
        config.logger.exception('[Vocabulary] command failed: %s', e)
        return
