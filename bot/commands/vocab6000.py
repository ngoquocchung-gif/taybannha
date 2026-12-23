import asyncio
import datetime
import html
import re
import unicodedata

from appchat import F, Router
from appchat.exceptions import ChatBadRequest, ChatForbiddenError
from appchat.filters import Command
from appchat.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message, WebAppInfo

from system import config, i18n, vocab6000 as v6, vocab6000_audio as la, vocab6000_l10n as l10n
from system.i18n import tr

router = Router()
CEFR_DOT = {'A1': '🟢', 'A2': '🔵', 'B1': '🟡', 'B2': '🟠', 'C1': '🟣'}
GRADE_LABEL = {'again': '🔁 Again', 'hard': '😓 Hard', 'good': '🙂 Good', 'easy': '😎 Easy'}


def _e(v):
    return html.escape(str(v or ''))


def _webapp_row():
    if config.WEBAPP_BASE_URL:
        return [InlineKeyboardButton(text=tr('bot.cmd_vocab6000.mo_mindmap_6000_tu'), web_app=WebAppInfo(url=f'{config.WEBAPP_BASE_URL}/webapp/tu6000/'))]
    return []


def _home_markup():
    rows = [r for r in [_webapp_row()] if r]
    rows += [
        [InlineKeyboardButton(text=tr('bot.cmd_vocab6000.hoc_hom_nay'), callback_data='v6:start'), InlineKeyboardButton(text=tr('bot.cmd_vocab6000.tien_do'), callback_data='v6:stats')],
        [InlineKeyboardButton(text=tr('bot.cmd_vocab6000.lich_gui_tu_hang_ngay'), callback_data='v6:push'), InlineKeyboardButton(text=tr('bot.cmd_vocab6000.tu_cua_hom_nay'), callback_data='v6:list')],
        [InlineKeyboardButton(text=tr('bot.cmd_vocab6000.muc_tieu_moi_ngay'), callback_data='v6:goal'), InlineKeyboardButton(text=tr('bot.cmd_vocab6000.giong_uk_us'), callback_data='v6:accent')],
        [InlineKeyboardButton(text=tr('bot.cmd_vocab6000.menu_tu_vung'), callback_data='menu:vocab')],
    ]
    return InlineKeyboardMarkup(inline_keyboard=rows)


def _home_text(uid):
    s = v6.get_settings(uid)
    sess = v6.today_session(uid)
    d = v6.dashboard(uid)
    t = v6.topics()
    lines = [
        tr('bot.cmd_vocab6000.6000_tu_vung_giao_tiep_mindmap'), '',
        tr('bot.cmd_vocab6000.30_chu_de_200_tu_cefr', total=t['total']),
        '', tr('bot.cmd_vocab6000.ngay_lo_trinh_300_giai_doan', plan_day=sess['plan_day'], phase=sess['phase']),
        tr('bot.cmd_vocab6000.da_hoc_nho_tot_can_on', learned=d['learned'], mastered=d['mastered'], due=d['due']),
        tr('bot.cmd_vocab6000.chuoi_ngay_hoc_muc_tieu_tu', streak=d['streak'], daily_goal=s['daily_goal']),
        tr('bot.cmd_vocab6000.hom_nay_tu_moi_tu_den', learned_today=sess['learned_today'], new_quota=sess['new_quota'], due=len(sess['due'])),
    ]
    if sess['reason']:
        lines += ['', f"⚠️ {_e(sess['reason'])}"]
    lines += ['', tr('bot.cmd_vocab6000.hoc_trong_chat_bang_hoc_hom')]
    return '\n'.join(lines)


def _ipa(w, accent):
    a = w.get('ipa_uk') if accent == 'uk' else w.get('ipa_us')
    b = w.get('ipa_us') if accent == 'uk' else w.get('ipa_uk')
    label = 'UK' if accent == 'uk' else 'US'
    if a:
        return f'{label} {a}'
    if b:
        return f"{'US' if accent == 'uk' else 'UK'} {b}"
    return tr('bot.cmd_vocab6000.chua_co_ipa_da_kiem_chung')


def _slug(text):
    t = unicodedata.normalize('NFD', str(text or '')).replace('đ', 'd').replace('Đ', 'D')
    t = ''.join(ch for ch in t if unicodedata.category(ch) != 'Mn')
    return re.sub(r'[^A-Za-z0-9]+', '_', t).strip('_').lower()


def _date_vn(now=None):
    return datetime.datetime.strptime(v6.today(now), '%Y-%m-%d').strftime('%d/%m/%Y')


def _tags(day=None, words=(), extra=()):
    tags = ['#tu6000']
    if day:
        tags.append(f'#ngay{int(day):03d}')
    seen = []
    for w in words:
        t = v6.topic_name(w['topic_id']) or {}
        tag = '#' + _slug(t.get('name_vi' if i18n.ui() == 'vi' else 'name_en', w['topic_id']))
        if tag not in seen:
            seen.append(tag)
    tags += seen[:4] + list(extra)
    return ' '.join(tags)


def _topic_line(w):
    t = v6.topic_name(w['topic_id']) or {}
    br = next((b for b in t.get('branches', []) if b['id'] == w['branch_id']), {})
    return f"{t.get('icon', '')} {_e(l10n.topic_label(t))} › {_e(l10n.topic_label(br))}"


def _gloss(w, extra=None):
    extra = extra or {}
    if i18n.support() == l10n.SOURCE:
        return {'flag': '🇻🇳', 'meaning': w.get('meaning_vi') or '', 'other': w.get('additional_meanings') or [],
                'example': w.get('example_vi') or extra.get('example_vi') or '', 'note': w.get('usage_note') or extra.get('usage_note') or ''}
    row = l10n.entry(w['id']) or {}
    return {'flag': '📖', 'meaning': row.get('meaning') or '', 'other': row.get('other') or [],
            'example': (row.get('example') if w.get('example_en') else extra.get('example_vi')) or '',
            'note': row.get('note') or extra.get('usage_note') or ''}


def _no_meaning():
    return tr('v6.l10n.no_meaning', _ns='app', _lang=i18n.ui(), support_lang=i18n.name_of(i18n.support(), i18n.ui()))


async def _localize(uid, ids):
    error = await asyncio.to_thread(l10n.try_ensure, uid, ids)
    return f'\n\n⚠️ {_e(error)}' if error else ''


def _front(w, kind, sess, accent):
    head = tr('bot.cmd_vocab6000.tu_moi') if kind == 'new' else tr('bot.cmd_vocab6000.on_tap')
    pos = ', '.join(w.get('part_of_speech') or [])
    return (tr('bot.cmd_vocab6000.tu_moi_con_tu_can_on', head=head, cefr=CEFR_DOT.get(w['cefr'], ''), cefr2=w['cefr'], w=_topic_line(w), word=_e(w['word']), w2=_e(_ipa(w, accent)), pos=_e(pos) or '—', learned_today=sess['learned_today'], new_quota=sess['new_quota'], due=len(sess['due'])))


def _back(w, accent, extra=None, result=None):
    extra = extra or {}
    g = _gloss(w, extra)
    lines = [f"📌 <b>{_e(w['word'])}</b> · {_e(_ipa(w, accent))} · {CEFR_DOT.get(w['cefr'], '')} {w['cefr']}",
             f"{g['flag']} <b>{_e(g['meaning'] or _no_meaning())}</b>"]
    if g['other']:
        lines.append('➕ ' + _e('; '.join(g['other'])))
    ex_en = w.get('example_en') or extra.get('example_en')
    if ex_en:
        src = '' if w.get('example_en') else ' <i>(AI)</i>'
        lines += ['', f"💬 {_e(ex_en)}{src}"]
        if g['example']:
            lines.append(f"↳ {_e(g['example'])}")
    col = extra.get('collocations') or []
    if col:
        lines.append('🔗 ' + _e(' · '.join(col[:4])))
    if w.get('related_phrases'):
        lines.append('🧩 ' + _e(' · '.join(w['related_phrases'][:3])))
    if w.get('word_family'):
        lines.append('👪 ' + _e(', '.join(w['word_family'][:5])))
    if g['note']:
        lines.append('📝 ' + _e(g['note']))
    lines.insert(1, _topic_line(w))
    if result:
        lines += ['', result]
    else:
        lines += ['', tr('bot.cmd_vocab6000.ban_nho_tu_nay_o_muc')]
    day = v6.word_day(w['id'])
    lines += ['', _tags(day, [w], [f"#{w['cefr']}"])]
    return '\n'.join(lines)


def _front_kb(wid):
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=tr('bot.cmd_vocab6000.xem_nghia'), callback_data=f'v6:show:{wid}'), InlineKeyboardButton(text=tr('bot.cmd_vocab6000.nghe'), callback_data=f'v6:audio:{wid}')],
        [InlineKeyboardButton(text=tr('bot.cmd_vocab6000.6000_tu'), callback_data='v6:open:home')],
    ])


def _done_kb(wid):
    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=tr('bot.cmd_vocab6000.nghe'), callback_data=f'v6:audio:{wid}')]])


def _back_kb(wid):
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=GRADE_LABEL['again'], callback_data=f'v6:g:{wid}:again'), InlineKeyboardButton(text=GRADE_LABEL['hard'], callback_data=f'v6:g:{wid}:hard')],
        [InlineKeyboardButton(text=GRADE_LABEL['good'], callback_data=f'v6:g:{wid}:good'), InlineKeyboardButton(text=GRADE_LABEL['easy'], callback_data=f'v6:g:{wid}:easy')],
        [InlineKeyboardButton(text=tr('bot.cmd_vocab6000.nghe'), callback_data=f'v6:audio:{wid}'), InlineKeyboardButton(text=tr('bot.cmd_vocab6000.6000_tu'), callback_data='v6:open:home')],
    ])


async def _edit(message, text, kb):
    try:
        return await message.edit_text(text, parse_mode='HTML', reply_markup=kb)
    except ChatBadRequest as exc:
        if 'message is not modified' in str(exc).lower():
            return message
        return await message.answer(text, parse_mode='HTML', reply_markup=kb)


async def _show_next(message, uid, edit=False):
    wid, kind, sess = await asyncio.to_thread(v6.next_card, uid)
    if not wid:
        text = (tr('bot.cmd_vocab6000.hoan_thanh_muc_tieu_hom_nay', learned_today=sess['learned_today'], new_quota=sess['new_quota'])
                + (f"\n⚠️ {_e(sess['reason'])}\n" if sess['reason'] else '')
                + tr('bot.cmd_vocab6000.quay_lai_vao_ngay_mai_hoac'))
        kb = InlineKeyboardMarkup(inline_keyboard=[r for r in [_webapp_row(), [InlineKeyboardButton(text=tr('bot.cmd_vocab6000.tien_do'), callback_data='v6:open:stats')]] if r])
        return await (_edit(message, text, kb) if edit else message.answer(text, parse_mode='HTML', reply_markup=kb))
    w = v6.word(wid)
    accent = (await asyncio.to_thread(v6.get_settings, uid))['accent']
    text = _front(w, kind, sess, accent)
    return await (_edit(message, text, _front_kb(wid)) if edit else message.answer(text, parse_mode='HTML', reply_markup=_front_kb(wid)))


PUSH_TIMES = ('06:30', '07:00', '12:00', '18:00', '20:00', '21:00')
MAX_CHUNK = 3800


def _word_line(i, w, accent):
    a = w.get('ipa_uk') if accent == 'uk' else w.get('ipa_us')
    a = a or w.get('ipa_us') or w.get('ipa_uk') or ''
    pos = ', '.join(w.get('part_of_speech') or [])
    head = f"<b>{i}. {_e(w['word'])}</b>" + (f' {_e(a)}' if a else '') + f" · {CEFR_DOT.get(w['cefr'], '')}{w['cefr']}" + (f' · <i>{_e(pos)}</i>' if pos else '')
    extra = {} if w.get('example_en') else v6.get_enrichment(w['id']) or {}
    g = _gloss(w, extra)
    out = f"{head}\n    → {_e(g['meaning'] or _no_meaning())}"
    ex_en = w.get('example_en') or extra.get('example_en')
    if ex_en:
        out += f"\n    💬 <i>{_e(ex_en)}</i>" + (f"\n    ↳ {_e(g['example'])}" if g['example'] else '')
    return out


def word_list_messages(head, words, accent, footer=''):
    days = sorted({d for d in (v6.word_day(w['id']) for w in words) if d})
    tags = _tags(days[0] if len(days) == 1 else None, words, [f'#ngay{d:03d}' for d in days] if len(days) > 1 else [])
    blocks, last = [], None
    for i, w in enumerate(words, 1):
        key = (w['topic_id'], w['branch_id'])
        if key != last:
            blocks.append('\n🏷️ <b>' + _topic_line(w) + '</b>')
            last = key
        blocks.append(_word_line(i, w, accent))
    chunks, cur = [], '\n'.join(head)
    for blk in blocks:
        if len(cur) + len(blk) + len(tags) + 40 > MAX_CHUNK:
            chunks.append(cur)
            cur = ''
        cur += '\n' + blk
    chunks.append(cur + (f'\n\n{footer}' if footer else ''))
    if len(chunks) > 1:
        chunks = [tr('bot.cmd_vocab6000.phan', c=c, k=k, chunks=len(chunks)) for k, c in enumerate(chunks, 1)]
    return [f'{c}\n\n{tags}' for c in chunks]


def daily_list_messages(uid, sess, accent, scheduled=False):
    words = sess['words']
    if not words:
        head = (tr('bot.cmd_vocab6000.ban_da_hoc_du_tu_moi') if sess['learned_today'] else tr('bot.cmd_vocab6000.hom_nay_khong_co_tu_moi'))
        body = [head]
        if sess['reason']:
            body.append(f"⚠️ {_e(sess['reason'])}")
        if sess['due']:
            body.append(tr('bot.cmd_vocab6000.ban_con_tu_can_on_bam', due=len(sess['due'])))
        body.append(tr('bot.cmd_vocab6000.xem_lai_bai_cac_ngay_truoc'))
        return ['\n\n'.join(body)]
    title = tr('bot.cmd_vocab6000.tu_vung_hom_nay') if scheduled else tr('bot.cmd_vocab6000.tu_vung_hom_nay_2')
    head = [f"{title} · {_date_vn()}", tr('bot.cmd_vocab6000.ngay_300_tu_moi', plan_day=sess['plan_day'], words=len(words)) + (tr('bot.cmd_vocab6000.tu_can_on', due=len(sess['due'])) if sess['due'] else '')]
    if sess['learned_today']:
        head.append(tr('bot.cmd_vocab6000.da_hoc_tu_hom_nay_day', learned_today=sess['learned_today']))
    if sess['reason']:
        head.append(tr('bot.cmd_vocab6000.muc_tieu_tu', reason=_e(sess['reason']), goal=sess['goal'], new_quota=sess['new_quota']))
    footer = tr('bot.cmd_vocab6000.doc_to_tung_tu_sau_do')
    return word_list_messages(head, words, accent, footer)


def archive_day_messages(day, accent):
    words = v6.day_words(day)
    head = [tr('bot.cmd_vocab6000.bai_hoc_ngay_300', day=day), tr('bot.cmd_vocab6000.tu_gui_lai_luc', words=len(words), v=_date_vn())]
    return word_list_messages(head, words, accent, tr('bot.cmd_vocab6000.day_la_ban_xem_lai_khong'))


async def _day_chunks(uid, day):
    accent = (await asyncio.to_thread(v6.get_settings, uid))['accent']
    words = await asyncio.to_thread(v6.day_words, day)
    notice = await _localize(uid, [w['id'] for w in words])
    chunks = await asyncio.to_thread(archive_day_messages, day, accent)
    chunks[-1] += notice
    return chunks


def daily_list_kb():
    rows = [[InlineKeyboardButton(text=tr('bot.cmd_vocab6000.lat_the_hoc_tung_tu'), callback_data='v6:cards'), InlineKeyboardButton(text=tr('bot.cmd_vocab6000.nghe_ca_danh_sach'), callback_data='v6:listaudio')]]
    rows += [r for r in [_webapp_row()] if r]
    rows.append([InlineKeyboardButton(text=tr('bot.cmd_vocab6000.doi_gio_gui'), callback_data='v6:open:push')])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def _push_text(uid, note=''):
    p = v6.get_push(uid)
    s = v6.get_settings(uid)
    status = tr('bot.cmd_vocab6000.dang_bat_gui_luc_moi_ngay', time=p['time']) if p['enabled'] else tr('bot.cmd_vocab6000.dang_tat')
    lines = [tr('bot.cmd_vocab6000.lich_gui_tu_hang_ngay_2'), '', status, tr('bot.cmd_vocab6000.so_tu_moi_moi_ngay', daily_goal=s['daily_goal']),
             tr('bot.cmd_vocab6000.gio_hien_tai_utc', v6=v6.local_hhmm(), TZ_OFFSET_HOURS=f'{v6.TZ_OFFSET_HOURS:+g}')]
    if p['last_sent_day']:
        lines.append(tr('bot.cmd_vocab6000.lan_gui_gan_nhat', last_sent_day=p['last_sent_day']))
    lines += ['', tr('bot.cmd_vocab6000.den_gio_bot_gui_danh_sach'),
              tr('bot.cmd_vocab6000.chon_gio_ben_duoi_hoac_go')]
    if not v6.PUSH_ENABLED:
        lines += ['', tr('bot.cmd_vocab6000.quan_tri_vien_dang_tat_tinh')]
    if note:
        lines += ['', note]
    return '\n'.join(lines)


def _push_kb(uid):
    p = v6.get_push(uid)
    g = v6.get_settings(uid)['daily_goal']
    times = [InlineKeyboardButton(text=('✅ ' if p['enabled'] and p['time'] == t else '') + t, callback_data=f'v6:pt:{t.replace(":", "")}') for t in PUSH_TIMES]
    counts = [InlineKeyboardButton(text=('✅ ' if g == n else '') + tr('bot.cmd_vocab6000.tu', num=n), callback_data=f'v6:pc:{n}') for n in v6.GOALS]
    return InlineKeyboardMarkup(inline_keyboard=[
        times[:3], times[3:], counts,
        [InlineKeyboardButton(text=tr('bot.cmd_vocab6000.tat_lich_gui') if p['enabled'] else tr('bot.cmd_vocab6000.bat_lich_gui'), callback_data='v6:poff' if p['enabled'] else 'v6:pon'),
         InlineKeyboardButton(text=tr('bot.cmd_vocab6000.gui_ngay'), callback_data='v6:list')],
        [InlineKeyboardButton(text=tr('bot.cmd_vocab6000.quay_lai'), callback_data='v6:home')],
    ])


def _first_note(p):
    if not p['enabled']:
        return tr('bot.cmd_vocab6000.da_tat_lich_gui_tu')
    when = tr('bot.cmd_vocab6000.hom_nay') if p.get('first_send') == 'today' else tr('bot.cmd_vocab6000.ngay_mai')
    return tr('bot.cmd_vocab6000.da_dat_lich_bot_se_gui', time=p['time'], when=when)


async def send_daily_list(target, uid, scheduled=False):
    sess = await asyncio.to_thread(v6.daily_words, uid)
    accent = (await asyncio.to_thread(v6.get_settings, uid))['accent']
    notice = await _localize(uid, [w['id'] for w in sess['words']])
    chunks = daily_list_messages(uid, sess, accent, scheduled)
    chunks[-1] += notice
    for i, chunk in enumerate(chunks):
        await target(uid, chunk, parse_mode='HTML', reply_markup=daily_list_kb() if i == len(chunks) - 1 else None)
    return [w['id'] for w in sess['words']]


async def send_scheduled(bots, now=None):
    if not bots:
        return 0
    sent = 0
    for uid in await asyncio.to_thread(v6.push_candidates, now):
        status, ids = 'failed', []
        for bot in bots:
            try:
                ids = await send_daily_list(bot.send_message, uid, scheduled=True)
                status = 'sent'
                break
            except ChatForbiddenError:
                status = 'blocked'
            except Exception as exc:
                config.logger.info('[Vocab6000] daily push to %s failed: %s', uid, str(exc)[:200])
        await asyncio.to_thread(v6.mark_pushed, uid, status, ids, now)
        if status == 'sent':
            sent += 1
            await asyncio.sleep(0.1)
    if sent:
        config.logger.info('[Vocab6000] sent %s daily word list(s)', sent)
    return sent


def _pct(x):
    return f"{round(100 * x['ok'] / x['n'])}% ({x['ok']}/{x['n']})" if x['n'] else tr('bot.cmd_vocab6000.chua_co')


def weekly_text(rep):
    prev = rep.get('previous') or {}

    def d(k):
        if k not in prev:
            return ''
        diff = rep[k] - prev[k]
        return f' ({"▲" if diff > 0 else "▼"}{abs(diff)})' if diff else ' (=)'

    names = {t['id']: t for t in v6.topics()['topics']}
    sk = rep['skills']
    lines = [tr('bot.cmd_vocab6000.bao_cao_tuan_tu', week=rep['week']), '',
             tr('bot.cmd_vocab6000.tong_tu_da_hoc', total_learned=rep['total_learned'], v=d('total_learned')),
             tr('bot.cmd_vocab6000.tu_moi_trong_tuan', new_words=rep['new_words'], v=d('new_words')),
             tr('bot.cmd_vocab6000.tu_nho_tot_tu_nho_lai', strong=rep['strong'], v=d('strong')),
             tr('bot.cmd_vocab6000.tu_dang_yeu_can_on', weak=rep['weak'], v=d('weak'), due=rep['due']),
             tr('bot.cmd_vocab6000.so_ngay_hoc_7_luot_lam', active_days=rep['active_days'], attempts=rep['attempts']),
             tr('bot.cmd_vocab6000.ty_le_nho_khi_on', x='—' if rep['retention'] is None else str(round(rep['retention'] * 100)) + '%'), '',
             f"🎧 Listening: {_pct(sk['listening'])}", tr('bot.cmd_vocab6000.speaking_cau_noi', production=_pct(sk['production'])), tr('bot.cmd_vocab6000.phat_am', pronunciation=_pct(sk['pronunciation']))]
    if rep.get('top_errors'):
        lines += ['', tr('bot.cmd_vocab6000.loi_pho_bien')] + [tr('bot.cmd_vocab6000.lan', category_vi=_e(e['category_vi']), wrong=_e(e['wrong'] or '…'), correct=_e(e['correct']), count_v=e['count']) for e in rep['top_errors']]
    if rep.get('topics'):
        lines += ['', tr('bot.cmd_vocab6000.chu_de_tien_bo') + ', '.join(f"{names[t]['icon']} {_e(l10n.topic_label(names[t]))} +{n}" for t, n in rep['topics'].items() if t in names)]
    g = rep.get('next_goal') or {}
    if g:
        lines += ['', tr('bot.cmd_vocab6000.tuan_toi_tu_moi_ngay', new_per_day=g['new_per_day'], focus_vi=_e(g['focus_vi']))]
    lines += ['', f"#tu6000 #baocaotuan #tuan{rep['week'].replace('-', '')}"]
    return '\n'.join(lines)


def weekly_kb():
    rows = [r for r in [_webapp_row()] if r]
    rows.append([InlineKeyboardButton(text=tr('bot.cmd_vocab6000.on_tu_den_han'), callback_data='v6:cards'), InlineKeyboardButton(text=tr('bot.cmd_vocab6000.tien_do'), callback_data='v6:open:stats')])
    return InlineKeyboardMarkup(inline_keyboard=rows)


async def send_weekly(bots, now=None):
    from system import vocab6000_smart as smart
    sent = 0
    for uid in await asyncio.to_thread(smart.weekly_candidates, now):
        rep = await asyncio.to_thread(smart.weekly_report, uid, None, now, False)
        for bot in bots:
            try:
                await bot.send_message(uid, weekly_text(rep), parse_mode='HTML', reply_markup=weekly_kb())
                sent += 1
                break
            except ChatForbiddenError:
                break
            except Exception as exc:
                config.logger.info('[Vocab6000] weekly report to %s failed: %s', uid, str(exc)[:200])
        await asyncio.to_thread(smart.mark_weekly_sent, uid, rep, now)
    return sent


async def push_loop(bots, interval=30):
    if not v6.PUSH_ENABLED:
        config.logger.info('[Vocab6000] daily word push is off (VOCAB6000_DAILY_PUSH=off)')
        return
    config.logger.info('[Vocab6000] daily word push on | UTC%+g', v6.TZ_OFFSET_HOURS)
    while True:
        try:
            await send_scheduled(bots)
            await send_weekly(bots)
        except Exception as exc:
            config.logger.warning('[Vocab6000] push loop error: %s', exc)
        await asyncio.sleep(interval)


def _stats_text(uid):
    d = v6.dashboard(uid)
    lv = ' · '.join(f"{CEFR_DOT[k]} {k}: {v['learned']}/{v['total']}" for k, v in d['by_level'].items())
    top = sorted(((tid, x) for tid, x in d['by_topic'].items()), key=lambda kv: -kv[1]['learned'])[:5]
    names = {t['id']: t for t in v6.topics()['topics']}
    tl = '\n'.join(f"{names[tid]['icon']} {_e(l10n.topic_label(names[tid]))}: {x['learned']}/200" for tid, x in top if x['learned'])
    sk = d['skills']
    skl = ' · '.join(f"{n}: {('%d%%' % sk[k]['score']) if sk[k]['score'] is not None else '—'}" for k, n in (('vocabulary', tr('bot.cmd_vocab6000.tu_vung')), ('listening', tr('bot.vocab6000_smart.nghe')), ('speaking', tr('bot.cmd_vocab6000.noi'))))
    text = (tr('bot.cmd_vocab6000.tien_do_6000_tu_da_hoc', learned=d['learned'], learning=d['learning'], review=d['review'], mastered=d['mastered'], due=d['due'], not_started=d['not_started'], streak=d['streak'], lv=lv, tl=tl or tr('bot.cmd_vocab6000.chua_hoc_chu_de_nao'), skl=skl))
    return text


def _uid(obj):
    return obj.from_user.id if getattr(obj, 'from_user', None) else obj.chat.id


@router.message(Command('tu6000', 'mindmap', '6000'))
async def cmd_home(m: Message):
    uid = m.chat.id
    if not v6.allowed(uid):
        await m.answer(tr('bot.cmd_vocab6000.lo_trinh_6000_tu_hien_chi'))
        return
    text = await asyncio.to_thread(_home_text, uid)
    await m.answer(text, parse_mode='HTML', reply_markup=_home_markup())


async def _reply(m):
    async def send(chat_id, text, **kw):
        return await m.answer(text, **kw)
    return send


@router.message(Command('tumoi', 'tuhomnay'))
async def cmd_today(m: Message):
    if not v6.allowed(m.chat.id):
        await m.answer(tr('bot.cmd_vocab6000.lo_trinh_6000_tu_hien_chi'))
        return
    await send_daily_list(await _reply(m), m.chat.id)


@router.message(Command('ngay', 'baihoc'))
async def cmd_day(m: Message):
    uid = m.chat.id
    if not v6.allowed(uid):
        await m.answer(tr('bot.cmd_vocab6000.lo_trinh_6000_tu_hien_chi'))
        return
    arg = (m.text or '').split(maxsplit=1)
    arg = arg[1].strip() if len(arg) > 1 else ''
    total = len(v6.plan()['days'])
    if not arg.isdigit() or not 1 <= int(arg) <= total:
        cur = (await asyncio.to_thread(v6.today_session, uid))['plan_day']
        days = list(range(max(1, cur - 5), cur + 1))
        kb = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=tr('bot.cmd_vocab6000.ngay', d=d), callback_data=f'v6:day:{d}') for d in days[i:i + 3]] for i in range(0, len(days), 3)])
        await m.answer(tr('bot.cmd_vocab6000.xem_lai_bai_hoc_ban_dang', cur=cur, total=total),
                       parse_mode='HTML', reply_markup=kb)
        return
    for chunk in await _day_chunks(uid, int(arg)):
        await m.answer(chunk, parse_mode='HTML')


@router.message(Command('tuan', 'baocaotuan'))
async def cmd_week(m: Message):
    uid = m.chat.id
    if not v6.allowed(uid):
        await m.answer(tr('bot.cmd_vocab6000.lo_trinh_6000_tu_hien_chi'))
        return
    from system import vocab6000_smart as smart
    rep = await asyncio.to_thread(smart.weekly_report, uid)
    await m.answer(weekly_text(rep), parse_mode='HTML', reply_markup=weekly_kb())


@router.message(Command('lichtu', 'guitu'))
async def cmd_schedule(m: Message):
    uid = m.chat.id
    if not v6.allowed(uid):
        await m.answer(tr('bot.cmd_vocab6000.lo_trinh_6000_tu_hien_chi'))
        return
    arg = (m.text or '').split(maxsplit=1)
    arg = arg[1].strip().lower() if len(arg) > 1 else ''
    note = ''
    if arg in ('tat', 'tắt', 'off', 'stop', 'dung', 'dừng'):
        note = _first_note(await asyncio.to_thread(v6.set_push, uid, False))
    elif arg in ('bat', 'bật', 'on'):
        note = _first_note(await asyncio.to_thread(v6.set_push, uid, True))
    elif arg:
        try:
            note = _first_note(await asyncio.to_thread(v6.set_push, uid, True, arg))
        except ValueError as exc:
            note = f'⚠️ {_e(exc)}'
    await m.answer(await asyncio.to_thread(_push_text, uid, note), parse_mode='HTML', reply_markup=await asyncio.to_thread(_push_kb, uid))


@router.callback_query(F.data.startswith('v6:'))
async def cb(c: CallbackQuery):
    if not c.message:
        await c.answer()
        return
    uid = c.message.chat.id
    if not v6.allowed(uid):
        await c.answer(tr('bot.cmd_vocab6000.tinh_nang_danh_cho_vip'), show_alert=True)
        return
    parts = c.data.split(':')
    action = parts[1] if len(parts) > 1 else 'home'
    try:
        if action == 'home':
            await c.answer()
            await _edit(c.message, await asyncio.to_thread(_home_text, uid), _home_markup())
        elif action in ('today', 'cards'):
            await c.answer()
            await _show_next(c.message, uid)
        elif action == 'open' and len(parts) == 3 and parts[2] in ('home', 'push', 'stats'):
            await c.answer()
            if parts[2] == 'home':
                await c.message.answer(await asyncio.to_thread(_home_text, uid), parse_mode='HTML', reply_markup=_home_markup())
            elif parts[2] == 'push':
                await c.message.answer(await asyncio.to_thread(_push_text, uid), parse_mode='HTML', reply_markup=await asyncio.to_thread(_push_kb, uid))
            else:
                await c.message.answer(await asyncio.to_thread(_stats_text, uid), parse_mode='HTML', reply_markup=_home_markup())
        elif action == 'day' and len(parts) == 3 and parts[2].isdigit():
            await c.answer()
            try:
                chunks = await _day_chunks(uid, int(parts[2]))
            except ValueError as exc:
                await c.message.answer(f'⚠️ {_e(exc)}')
                return
            for chunk in chunks:
                await c.message.answer(chunk, parse_mode='HTML')
        elif action == 'start':
            await c.answer(tr('bot.cmd_vocab6000.dang_gui_danh_sach_tu_hom'))
            await send_daily_list(c.bot.send_message, uid)
        elif action == 'show' and len(parts) == 3:
            w = v6.word(parts[2])
            if not w:
                await c.answer(tr('bot.cmd_vocab6000.khong_tim_thay_tu'), show_alert=True)
                return
            await c.answer()
            extra = await asyncio.to_thread(v6.get_enrichment, w['id'])
            if not extra and not w.get('example_en'):
                try:
                    extra, _ = await asyncio.to_thread(v6.enrich, w['id'], uid)
                except Exception:
                    extra = None
            accent = (await asyncio.to_thread(v6.get_settings, uid))['accent']
            notice = await _localize(uid, [w['id']])
            await _edit(c.message, _back(w, accent, extra) + notice, _back_kb(w['id']))
        elif action == 'g' and len(parts) == 4:
            wid, grade = parts[2], parts[3]
            if grade not in v6.GRADES or not v6.word(wid):
                await c.answer(tr('bot.cmd_vocab6000.du_lieu_khong_hop_le'), show_alert=True)
                return
            from system import vocab6000_smart as smart
            rec = (await asyncio.to_thread(smart.record, uid, [{'word_id': wid, 'activity': 'flashcard', 'grade': grade, 'correct': grade != 'again'}]))[0]['record']
            days = rec['interval_days']
            when = tr('bot.cmd_vocab6000.10_phut_nua') if days < 1 else tr('bot.cmd_vocab6000.ngay_nua', days=f'{days:g}')
            await c.answer(tr('bot.cmd_vocab6000.da_luu_on_lai_sau', when=when))
            w = v6.word(wid)
            accent = (await asyncio.to_thread(v6.get_settings, uid))['accent']
            extra = await asyncio.to_thread(v6.get_enrichment, wid)
            result = tr('bot.cmd_vocab6000.on_lai_sau', GRADE_LABEL=GRADE_LABEL[grade], v=_date_vn(), when=when)
            await _edit(c.message, _back(w, accent, extra, result), _done_kb(wid))
            await _show_next(c.message, uid)
        elif action == 'push':
            await c.answer()
            await _edit(c.message, await asyncio.to_thread(_push_text, uid), await asyncio.to_thread(_push_kb, uid))
        elif action in ('pt', 'pon', 'poff', 'pc'):
            note = ''
            if action == 'pt' and len(parts) == 3 and len(parts[2]) == 4:
                p = await asyncio.to_thread(v6.set_push, uid, True, f'{parts[2][:2]}:{parts[2][2:]}')
                note = _first_note(p)
            elif action in ('pon', 'poff'):
                note = _first_note(await asyncio.to_thread(v6.set_push, uid, action == 'pon'))
            elif action == 'pc' and len(parts) == 3 and parts[2].isdigit() and int(parts[2]) in v6.GOALS:
                await asyncio.to_thread(v6.update_settings, uid, int(parts[2]))
                note = tr('bot.cmd_vocab6000.moi_ngay_se_co_tu_moi', parts=parts[2])
            await c.answer()
            await _edit(c.message, await asyncio.to_thread(_push_text, uid, note), await asyncio.to_thread(_push_kb, uid))
        elif action == 'list':
            await c.answer(tr('bot.cmd_vocab6000.dang_gui_danh_sach_tu_hom'))
            await send_daily_list(c.bot.send_message, uid)
        elif action == 'listaudio':
            sess = await asyncio.to_thread(v6.daily_words, uid)
            ids = [w['id'] for w in sess['words']] or await asyncio.to_thread(v6.last_pushed_ids, uid)
            meta = la.list_meta(ids, await asyncio.to_thread(la.accent_of, uid))
            words, accent = meta['v6list']['words'], meta['v6list']['accent']
            if not words:
                await c.answer(tr('bot.cmd_vocab6000.khong_co_tu_nao_de_doc'), show_alert=True)
                return
            await c.answer()
            voice = tr('bot.cmd_vocab6000.anh_anh') if accent == 'uk' else tr('bot.cmd_vocab6000.anh_my')
            await c.message.answer(tr('bot.cmd_vocab6000.tu_tts_giong', words=len(words), v=_date_vn(), voice=voice) + ', '.join(_e(w['w']) for w in words), meta=meta)
        elif action == 'stats':
            await c.answer()
            await _edit(c.message, await asyncio.to_thread(_stats_text, uid), _home_markup())
        elif action == 'goal':
            if len(parts) == 3:
                await asyncio.to_thread(v6.update_settings, uid, int(parts[2]))
                await c.answer(tr('bot.cmd_vocab6000.muc_tieu_moi_tu_ngay', parts=parts[2]))
                await _edit(c.message, await asyncio.to_thread(_home_text, uid), _home_markup())
            else:
                await c.answer()
                kb = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=tr('bot.cmd_vocab6000.tu_2', g=g), callback_data=f'v6:goal:{g}') for g in v6.GOALS],
                                                           [InlineKeyboardButton(text=tr('bot.cmd_vocab6000.quay_lai'), callback_data='v6:home')]])
                await _edit(c.message, tr('bot.cmd_vocab6000.chon_so_tu_moi_moi_ngay'), kb)
        elif action == 'accent':
            if len(parts) == 3 and parts[2] in ('uk', 'us'):
                await asyncio.to_thread(v6.update_settings, uid, None, parts[2])
                await c.answer(tr('bot.cmd_vocab6000.da_doi_giong') + (tr('bot.cmd_vocab6000.anh_anh') if parts[2] == 'uk' else tr('bot.cmd_vocab6000.anh_my')))
                await _edit(c.message, await asyncio.to_thread(_home_text, uid), _home_markup())
            else:
                await c.answer()
                kb = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text='🇬🇧 British (UK)', callback_data='v6:accent:uk'),
                                                            InlineKeyboardButton(text='🇺🇸 American (US)', callback_data='v6:accent:us')],
                                                           [InlineKeyboardButton(text=tr('bot.cmd_vocab6000.quay_lai'), callback_data='v6:home')]])
                await _edit(c.message, tr('bot.cmd_vocab6000.chon_giong_phat_am_phien_am'), kb)
        else:
            await c.answer()
    except Exception as exc:
        config.logger.exception('[Vocab6000] callback failed: %s', exc)
        try:
            await c.answer(tr('bot.cmd_vocab6000.co_loi_vui_long_thu_lai'), show_alert=True)
        except Exception:
            pass
