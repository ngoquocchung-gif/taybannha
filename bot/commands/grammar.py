import asyncio
from appchat.types import InlineKeyboardButton, InlineKeyboardMarkup
from pathlib import Path
import subprocess, tempfile
from .common import *
from system import language

router = Router()
learner.init_db()

_TOPICS = {
    'basic': 'one high-value basic grammar pattern for daily communication',
    'tenses': 'one practical English tense used in real conversation',
    'questions': 'natural English question formation',
    'conditionals': 'one useful conditional pattern',
    'prepositions': 'one high-frequency preposition pattern',
    'conversation': 'one grammar pattern that makes spoken English more natural',
    'mistakes': 'a grammar pattern connected to mistakes this learner has made',
}


def _norm(value):
    return ' '.join(str(value or '').strip().lower().split())


def _esc(value):
    return html.escape(str(value or '').strip())


def _card(v, title=ltr('bot.grammar.card.ngu_phap')):
    status = {'learning': tr('bot.grammar.card.dang_hoc'), 'familiar': tr('bot.grammar.card.da_nam'), 'weak': tr('bot.grammar.card.can_cung_co')}.get(v.get('status'), tr('bot.grammar.card.dang_hoc'))
    return (
        tr('bot.grammar.card.cau_truc_vi_du_loi_thuong', title=title, title2=_esc(v.get("title")), explanation=_esc(v.get("explanation")), structure=_esc(v.get("structure")) or "—", examples=_esc(v.get("examples")) or "—", common_mistake=_esc(v.get("common_mistake")) or "—", status=status, correct=int(v.get("correct") or 0), wrong=int(v.get("wrong") or 0))
    )


def _wav_to_mp3(wav):
    with tempfile.TemporaryDirectory(prefix='grammar_tts_') as td:
        wav_path = Path(td) / 'input.wav'
        mp3_path = Path(td) / 'output.mp3'
        wav_path.write_bytes(wav)
        try:
            import imageio_ffmpeg
            ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
        except Exception:
            ffmpeg = 'ffmpeg'
        subprocess.run([ffmpeg, '-y', '-loglevel', 'error', '-i', str(wav_path), '-codec:a', 'libmp3lame', '-b:a', '128k', str(mp3_path)], check=True, timeout=120)
        return mp3_path.read_bytes()


def _safe_edit(target, text, reply_markup=None):
    try:
        return target.edit_text(text, parse_mode='HTML', reply_markup=reply_markup)
    except ChatBadRequest as e:
        if 'message is not modified' in str(e).lower():
            return None
        raise


def _keyboard(token, answer=False):
    rows = [[InlineKeyboardButton(text=tr('bot.grammar.keyboard.nghe_vi_du'), callback_data=f'grammar:audio:{token}')]]
    if answer:
        rows.append([
            InlineKeyboardButton(text=tr('bot.grammar.keyboard.nam_roi'), callback_data=f'grammar:answer:{token}:1'),
            InlineKeyboardButton(text=tr('bot.grammar.keyboard.chua_nho'), callback_data=f'grammar:answer:{token}:0'),
        ])
    rows += [
        [InlineKeyboardButton(text=tr('bot.menu.grammar_menu.chu_diem_moi'), callback_data='grammar:new'), InlineKeyboardButton(text=tr('bot.menu.grammar_menu.on_ngu_phap'), callback_data='grammar:review')],
        [InlineKeyboardButton(text=tr('bot.grammar.keyboard.can_cung_co'), callback_data='grammar:weak'), InlineKeyboardButton(text=tr('bot.menu.writing_menu.thong_ke'), callback_data='grammar:stats')],
        [InlineKeyboardButton(text=tr('bot.grammar.keyboard.ngu_phap'), callback_data='menu:grammar')],
    ]
    return InlineKeyboardMarkup(inline_keyboard=rows)


def _generate_new(chat_id, category):
    s = learner.get_student(chat_id)
    known = learner.grammar_keys(chat_id, 300)
    known_text = ', '.join(known) if known else tr('bot.grammar.generate_new.chua_co_chu_diem_nao')
    ctx = language.language_context(s)
    S = 'simple Spanish' if language.support_is_target(ctx) else ctx['support_name_en']
    prompt = f'''You are an expert English tutor for {language.learner_phrase(ctx)} at CEFR {s['level']}.
Create new grammar learning material for category: {category}.
{language.lesson_prompt(s)}
The learner has already studied these grammar topics. DO NOT repeat them or merely rename them:
{known_text}
Return ONE JSON object with key "candidates" containing 5 distinct candidates ranked best to worst.
Each candidate must contain exactly: topic_key, title, explanation, structure, examples, common_mistake, quiz.
The topic_key must be a short stable English identifier for the grammar concept.
Rules: practical, level-appropriate, high-frequency, conversation-oriented, genuinely different from excluded topics.
examples MUST be a single plain-text string containing 2-3 natural English examples, each separated by a newline, with a meaning in {S} when useful. Do not return examples as an array.
explanation and common_mistake are written in {S}; when it helps, contrast with typical {language.l1_name(ctx) or 'learner'} mistakes.
explanation, structure, common_mistake, and quiz MUST also be plain-text strings, never arrays or objects.
quiz must be one short self-check question with a clear expected answer.
Do not return Markdown.

{language.prompt_block(s, ctx, areas=('grammar',), limit=4)}'''
    data = ai.generate_json(prompt)
    candidates = data.get('candidates') if isinstance(data, dict) else data
    if isinstance(candidates, dict):
        candidates = [candidates]
    if not isinstance(candidates, list):
        raise ValueError(tr('bot.grammar.generate_new.ai_khong_tra_danh_sach_chu'))
    known_set = {_norm(x) for x in known}
    for item in candidates:
        if not isinstance(item, dict):
            continue
        key = _norm(item.get('topic_key'))
        title = str(item.get('title') or '').strip()
        if not key or not title or key in known_set:
            continue
        if learner.get_grammar(chat_id, key):
            continue
        item['topic_key'] = key
        return item
    raise ValueError(tr('bot.grammar.generate_new.ai_khong_tim_duoc_chu_diem'))


async def _show_new(target, chat_id, category):
    d = await asyncio.to_thread(_generate_new, chat_id, category)
    key = _norm(d.get('topic_key'))
    if not key or learner.get_grammar(chat_id, key):
        raise ValueError(tr('bot.grammar.show_new.chu_diem_vua_chon_da_ton'))
    learner.add_grammar(chat_id, key, d.get('title', ''), category, d.get('explanation', ''), d.get('structure', ''), d.get('examples', ''), d.get('common_mistake', ''), d.get('quiz', ''))
    v = learner.get_grammar(chat_id, key)
    await _safe_edit(target, _card(v, tr('bot.grammar.show_new.chu_diem_moi')), _keyboard(v['audio_token']))


@router.callback_query(F.data.startswith('grammar:'))
async def cb_grammar_action(c: CallbackQuery):
    action = c.data.split(':', 1)[1]
    if not c.message:
        await c.answer(); return
    try:
        if action == 'stats':
            s = learner.grammar_stats(c.message.chat.id)
            await c.answer()
            await _safe_edit(c.message, tr('bot.grammar.cb_grammar_action.kho_ngu_phap_ca_nhan_chu', total=s["total"], learning=s["learning"], familiar=s["familiar"], weak=s["weak"], due=s["due"]), reply_markup=menu.grammar_menu())
            return
        if action == 'review':
            rows = learner.grammar_due(c.message.chat.id, 1) or learner.grammar_weak(c.message.chat.id, 1)
            await c.answer()
            if not rows:
                await _safe_edit(c.message, tr('bot.grammar.cb_grammar_action.chua_co_ngu_phap_nao_can'), menu.grammar_menu()); return
            v = rows[0]
            await _safe_edit(c.message, _card(v, tr('bot.grammar.cb_grammar_action.on_ngu_phap')), _keyboard(v['audio_token'], True))
            await c.message.answer(tr('bot.grammar.cb_grammar_action.tu_kiem_tra', quiz=_esc(v.get("quiz"))), parse_mode='HTML')
            return
        if action == 'weak':
            rows = learner.grammar_weak(c.message.chat.id, 5)
            await c.answer()
            if not rows:
                await _safe_edit(c.message, tr('bot.grammar.cb_grammar_action.chua_phat_hien_chu_diem_yeu'), menu.grammar_menu()); return
            lines = [tr('bot.grammar.cb_grammar_action.ngu_phap_can_cung_co'), '', tr('bot.grammar.cb_grammar_action.cac_chu_diem_co_nhieu_cau')]
            for i, v in enumerate(rows, 1):
                lines.append(f'{i}. <b>{_esc(v["title"])}</b> · ❌ {v["wrong"]}')
            await _safe_edit(c.message, '\n'.join(lines), _keyboard(rows[0]['audio_token'], True)); return
        if action.startswith('audio:'):
            token = action.split(':', 1)[1]
            v = learner.get_grammar_by_token(c.message.chat.id, token)
            if not v: await c.answer(tr('bot.grammar.cb_grammar_action.khong_tim_thay_chu_diem_nay'), show_alert=True); return
            await c.answer(tr('bot.grammar.cb_grammar_action.dang_tao_vi_du_phat_am'))
            text = str(v.get('examples') or v.get('title') or '')
            wav, voice = await asyncio.to_thread(tts.synthesize, text, 'en-US')
            mp3 = await asyncio.to_thread(_wav_to_mp3, wav)
            await c.message.answer_audio(BufferedInputFile(mp3, filename=f'grammar_{v["audio_token"]}.mp3'), caption=f'🔊 {v["title"]} · voice {voice}')
            return
        if action.startswith('answer:'):
            _, token, result = action.split(':', 2)
            v = learner.get_grammar_by_token(c.message.chat.id, token)
            if not v: await c.answer(tr('bot.grammar.cb_grammar_action.chu_diem_nay_khong_con_trong'), show_alert=True); return
            updated = learner.record_grammar_result(c.message.chat.id, v['topic_key'], result == '1')
            await c.answer(tr('bot.grammar.cb_grammar_action.tot_lich_on_da_duoc_cap') if result == '1' else tr('bot.grammar.cb_grammar_action.khong_sao_chu_diem_nay_se'))
            if updated:
                await _safe_edit(c.message, _card(updated, tr('bot.grammar.cb_grammar_action.ket_qua_on_tap')), _keyboard(updated['audio_token'], True))
            return
        category = _TOPICS.get(action, 'daily English grammar')
        await c.answer(tr('bot.grammar.cb_grammar_action.dang_chon_mot_chu_diem_moi'))
        await _show_new(c.message, c.message.chat.id, category)
    except ChatBadRequest as e:
        if 'message is not modified' in str(e).lower():
            await c.answer(tr('bot.grammar.cb_grammar_action.ban_dang_o_dung_chu_diem')); return
        config.logger.exception('[Grammar] callback failed: %s', e)
        await c.answer()
    except Exception as e:
        config.logger.exception('[Grammar] callback failed: %s', e)
        await c.answer()


@router.message(Command('grammar'))
async def grammar_cmd(m: Message):
    status = await m.answer(tr('bot.grammar.grammar_cmd.dang_chon_mot_chu_diem_ngu'))
    try:
        await _show_new(status, m.chat.id, 'daily English grammar')
    except Exception as e:
        config.logger.exception('[Grammar] command failed: %s', e)
        try:
            await status.delete()
        except Exception:
            pass
