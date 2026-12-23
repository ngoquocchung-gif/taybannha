import asyncio
import base64
import binascii

from aiohttp import web

from system import config, vocab6000_ai as vai, vocab6000_l10n as l10n, vocab6000_smart as smart
from system.live_webapp import _json_body
from system.vocab6000_web import _NO_CACHE, _err, _user
from system.i18n import tr


def _ai_error(exc):
    if isinstance(exc, vai.RateLimited):
        return _err(429, str(exc))
    if isinstance(exc, vai.QuotaExceeded):
        return _err(402, str(exc))
    if isinstance(exc, vai.Unavailable):
        return web.json_response({'ok': False, 'ai_unavailable': True, 'message': str(exc)}, status=503)
    if isinstance(exc, ValueError):
        return _err(400, str(exc))
    config.logger.exception('[Vocab6000] smart AI error: %s', exc)
    return _err(500, tr('bot.vocab6000_smart_web.co_loi_khi_xu_ly_vui'))


async def _run(fn, *a, **kw):
    try:
        return await asyncio.to_thread(fn, *a, **kw), None
    except (vai.RateLimited, vai.QuotaExceeded, vai.Unavailable, ValueError) as exc:
        return None, _ai_error(exc)


async def api_state(request):
    uid = _user(request)
    st = await asyncio.to_thread(smart.state, uid)
    st['ai'] = vai.available()
    return web.json_response({'ok': True, **st}, headers=_NO_CACHE)


async def api_events(request):
    uid = _user(request)
    data = await _json_body(request, limit=256 * 1024)
    items = data.get('items')
    if not isinstance(items, list) or not 1 <= len(items) <= 100:
        return _err(400, 'items must contain 1-100 attempts')
    res, err = await _run(smart.record, uid, items)
    return err or web.json_response({'ok': True, 'results': res})


async def api_settings(request):
    uid = _user(request)
    if request.method == 'GET':
        return web.json_response({'ok': True, 'settings': await asyncio.to_thread(smart.get_settings, uid)})
    data = await _json_body(request)
    res, err = await _run(smart.update_settings, uid, data.get('algorithm'), data.get('session_minutes'), data.get('difficulty'), data.get('reset_placement') is True)
    return err or web.json_response({'ok': True, 'settings': res})


async def api_errors(request):
    uid = _user(request)
    if request.method == 'GET':
        return web.json_response({'ok': True, 'errors': await asyncio.to_thread(smart.errors, uid, True)})
    data = await _json_body(request)
    res, err = await _run(smart.fix_error, uid, str(data.get('id') or ''), bool(data.get('correct')))
    return err or web.json_response({'ok': True, 'error': res})


async def api_placement(request):
    uid = _user(request)
    if request.method == 'GET':
        return web.json_response({'ok': True, 'test': await asyncio.to_thread(smart.placement_test), 'settings': await asyncio.to_thread(smart.get_settings, uid)})
    data = await _json_body(request, limit=128 * 1024)
    res, err = await _run(smart.placement_submit, uid, data.get('answers'))
    return err or web.json_response({'ok': True, 'result': res})


async def api_weekly(request):
    uid = _user(request)
    week = request.query.get('week')
    if week:
        try:
            week = smart.week_start(week)
        except ValueError:
            return _err(400, 'bad week')
    return web.json_response({'ok': True, 'report': await asyncio.to_thread(smart.weekly_report, uid, week)})


async def api_analytics(request):
    uid = _user(request)
    an = await asyncio.to_thread(smart.analytics, uid)
    chats, _ = await asyncio.to_thread(smart.chat_counts, uid)
    return web.json_response({'ok': True, 'analytics': an, 'badges': smart.badges_from(an, chats[1])})


async def api_palace(request):
    uid = _user(request)
    if request.method == 'GET':
        return web.json_response({'ok': True, 'palaces': await asyncio.to_thread(smart.palace_list, uid)})
    data = await _json_body(request, limit=128 * 1024)
    if request.method == 'DELETE' or data.get('delete'):
        await asyncio.to_thread(smart.palace_delete, uid, str(data.get('id') or ''))
        return web.json_response({'ok': True})
    res, err = await _run(smart.palace_save, uid, data.get('palace'))
    return err or web.json_response({'ok': True, 'palace': res})


async def api_sentence(request):
    uid = _user(request)
    if request.method == 'GET':
        return web.json_response({'ok': True, 'sentences': await asyncio.to_thread(smart.sentences, uid, request.query.get('word_id'))})
    data = await _json_body(request)
    res, err = await _run(vai.check_sentence, uid, str(data.get('word_id') or ''), data.get('text'), 'elaborate' if data.get('mode') == 'elaborate' else 'example',
                          data.get('question'))
    return err or web.json_response({'ok': True, 'result': res})


async def api_elaborate(request):
    _user(request)
    res, err = await _run(vai.elaboration_questions, request.match_info['word_id'])
    return err or web.json_response({'ok': True, 'questions': res})


async def api_chat_start(request):
    uid = _user(request)
    data = await _json_body(request)
    res, err = await _run(vai.chat_start, uid, str(data.get('mode') or 'daily'), bool(data.get('guided', True)), data.get('topic_id'))
    return err or web.json_response({'ok': True, 'session': res})


async def api_chat_turn(request):
    uid = _user(request)
    data = await _json_body(request)
    res, err = await _run(vai.chat_turn, uid, str(data.get('id') or ''), data.get('text'))
    return err or web.json_response({'ok': True, 'turn': res})


async def api_chat_end(request):
    uid = _user(request)
    data = await _json_body(request)
    res, err = await _run(vai.chat_end, uid, str(data.get('id') or ''))
    return err or web.json_response({'ok': True, 'report': res})


async def api_chat_history(request):
    uid = _user(request)
    return web.json_response({'ok': True, 'sessions': await asyncio.to_thread(vai.chat_history, uid)})


async def api_pron(request):
    uid = _user(request)
    data = await _json_body(request, limit=2_400_000)
    try:
        audio = base64.b64decode(str(data.get('audio') or ''), validate=True)
    except (binascii.Error, ValueError):
        return _err(400, 'audio must be base64 WAV')
    accent = 'us' if data.get('accent') == 'us' else 'uk'
    res, err = await _run(vai.evaluate_pronunciation, uid, data.get('target'), audio, accent, data.get('word_id'))
    return err or web.json_response({'ok': True, 'result': res})


async def api_l10n(request):
    uid = _user(request)
    if request.method == 'GET':
        lang = l10n.lang_of(request.query.get('lang'))
        rows = await asyncio.to_thread(l10n.cached, lang)
        return web.json_response({'ok': True, 'lang': lang, 'version': l10n.version(), 'ai': vai.available(), 'sounds': l10n.hard_sounds(lang), **rows}, headers=_NO_CACHE)
    data = await _json_body(request, limit=64 * 1024)
    if data.get('clear'):
        return web.json_response({'ok': True, 'removed': await asyncio.to_thread(l10n.clear, data.get('lang'))})
    words, texts = data.get('words') or [], data.get('texts') or []
    if not isinstance(words, list) or not isinstance(texts, list):
        return _err(400, 'bad request')
    res, err = await _run(l10n.ensure, uid, words, texts, data.get('lang'))
    return err or web.json_response({'ok': True, **res})


def add_routes(app):
    r = app.router
    r.add_route('*', '/api/v6/l10n', api_l10n)
    r.add_get('/api/v6/s/state', api_state)
    r.add_post('/api/v6/s/events', api_events)
    r.add_route('*', '/api/v6/s/settings', api_settings)
    r.add_route('*', '/api/v6/s/errors', api_errors)
    r.add_route('*', '/api/v6/s/placement', api_placement)
    r.add_get('/api/v6/s/weekly', api_weekly)
    r.add_get('/api/v6/s/analytics', api_analytics)
    r.add_route('*', '/api/v6/s/palace', api_palace)
    r.add_route('*', '/api/v6/s/sentence', api_sentence)
    r.add_get('/api/v6/s/elaborate/{word_id}', api_elaborate)
    r.add_post('/api/v6/s/chat/start', api_chat_start)
    r.add_post('/api/v6/s/chat/turn', api_chat_turn)
    r.add_post('/api/v6/s/chat/end', api_chat_end)
    r.add_get('/api/v6/s/chat/history', api_chat_history)
    r.add_post('/api/v6/s/pron', api_pron)
