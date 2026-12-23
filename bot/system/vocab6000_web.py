import asyncio
import time

from aiohttp import web

from system import config, vocab6000 as v6
from system.live_webapp import _current_user, _json_body
from system.i18n import tr

_NO_CACHE = {'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', 'Pragma': 'no-cache', 'Expires': '0'}


def _user(request):
    user = _current_user(request)
    uid = int(user['id'])
    if not v6.allowed(uid):
        raise web.HTTPForbidden(text=tr('bot.vocab6000_web.tinh_nang_6000_tu_hien_chi'))
    return uid


def _err(status, message):
    return web.json_response({'ok': False, 'message': message}, status=status)


async def api_state(request):
    try:
        uid = _user(request)
        settings, rows, dash, sess = await asyncio.gather(
            asyncio.to_thread(v6.get_settings, uid), asyncio.to_thread(v6.progress_rows, uid),
            asyncio.to_thread(v6.dashboard, uid), asyncio.to_thread(v6.today_session, uid))
        prog = [[r['word_id'], r['ease'], r['interval_days'], r['reps'], r['lapses'], r['correct'], r['wrong'], r['reviews'], r['last_review'],
                 r['next_review'], int(r['favorite'])] for r in rows]
        settings = {**settings, 'push': await asyncio.to_thread(v6.get_push, uid)}
        return web.json_response({'ok': True, 'server_time': time.time(), 'settings': settings, 'progress': prog,
                                  'progress_fields': ['word_id', 'ease', 'interval_days', 'reps', 'lapses', 'correct', 'wrong', 'reviews', 'last_review', 'next_review', 'favorite'],
                                  'dashboard': dash, 'today': sess}, headers=_NO_CACHE)
    except web.HTTPException:
        raise
    except Exception:
        config.logger.exception('[Vocab6000] state error')
        return _err(500, tr('bot.vocab6000_web.khong_tai_duoc_tien_do'))


async def api_review(request):
    uid = _user(request)
    data = await _json_body(request)
    try:
        rec = await asyncio.to_thread(v6.review, uid, str(data.get('word_id') or ''), str(data.get('grade') or ''))
    except ValueError as exc:
        return _err(400, str(exc))
    if data.get('seconds'):
        await asyncio.to_thread(v6.add_seconds, uid, data.get('seconds'))
    return web.json_response({'ok': True, 'record': rec})


async def api_favorite(request):
    uid = _user(request)
    data = await _json_body(request)
    try:
        rec = await asyncio.to_thread(v6.set_favorite, uid, str(data.get('word_id') or ''), bool(data.get('favorite')))
    except ValueError as exc:
        return _err(400, str(exc))
    return web.json_response({'ok': True, 'record': rec})


async def api_settings(request):
    uid = _user(request)
    if request.method == 'GET':
        s = await asyncio.to_thread(v6.get_settings, uid)
        return web.json_response({'ok': True, 'settings': {**s, 'push': await asyncio.to_thread(v6.get_push, uid)}})
    data = await _json_body(request)
    try:
        s = await asyncio.to_thread(v6.update_settings, uid, data.get('daily_goal'), data.get('accent'), data.get('sync_consent'))
        push = await asyncio.to_thread(v6.get_push, uid)
        if 'push_enabled' in data or 'push_time' in data:
            en = data.get('push_enabled')
            push = await asyncio.to_thread(v6.set_push, uid, None if en is None else bool(en), data.get('push_time'))
    except (ValueError, TypeError) as exc:
        return _err(400, str(exc))
    return web.json_response({'ok': True, 'settings': {**s, 'push': push}})


async def api_quiz(request):
    uid = _user(request)
    data = await _json_body(request, limit=256 * 1024)
    answers = data.get('answers')
    if not isinstance(answers, list) or not 1 <= len(answers) <= 100:
        return _err(400, 'answers must contain 1-100 items')
    res = await asyncio.to_thread(v6.save_quiz, uid, str(data.get('kind') or 'quiz'), data.get('topic_id'), answers, None, data.get('scheduled') is not True)
    return web.json_response({'ok': True, 'result': res})


async def api_skill(request):
    uid = _user(request)
    data = await _json_body(request)
    try:
        await asyncio.to_thread(v6.record_skill, uid, str(data.get('skill') or ''), bool(data.get('correct')))
    except ValueError as exc:
        return _err(400, str(exc))
    return web.json_response({'ok': True})


async def api_time(request):
    uid = _user(request)
    data = await _json_body(request)
    await asyncio.to_thread(v6.add_seconds, uid, data.get('seconds'))
    return web.json_response({'ok': True})


async def api_enrich(request):
    uid = _user(request)
    wid = request.match_info['word_id']
    if wid not in v6.index():
        return _err(404, tr('bot.cmd_vocab6000.khong_tim_thay_tu'))
    try:
        data, fresh = await asyncio.to_thread(v6.enrich, wid, uid)
    except PermissionError as exc:
        return _err(429 if 'rate' in str(exc) else 403, tr('bot.vocab6000_web.tam_thoi_chua_tao_them_vi'))
    except Exception:
        config.logger.exception('[Vocab6000] enrich failed %s', wid)
        return _err(502, tr('bot.vocab6000_web.ai_chua_tao_duoc_vi_du'))
    return web.json_response({'ok': True, 'fresh': fresh, 'data': data, 'source': 'ai'})


async def api_enrich_cached(request):
    _user(request)
    wid = request.match_info['word_id']
    data = await asyncio.to_thread(v6.get_enrichment, wid)
    return web.json_response({'ok': True, 'data': data})


async def api_backup(request):
    uid = _user(request)
    if request.method == 'GET':
        data = await asyncio.to_thread(v6.export_backup, uid)
        return web.json_response({'ok': True, 'backup': data})
    data = await _json_body(request, limit=4 * 1024 * 1024)
    try:
        res = await asyncio.to_thread(v6.import_backup, uid, data.get('backup'), 'replace' if data.get('mode') == 'replace' else 'merge')
    except ValueError as exc:
        return _err(400, str(exc))
    return web.json_response({'ok': True, 'result': res})


def add_routes(app):
    from system import vocab6000_audio_web, vocab6000_smart_web
    vocab6000_smart_web.add_routes(app)
    vocab6000_audio_web.add_routes(app)
    app.router.add_get('/api/v6/state', api_state)
    app.router.add_post('/api/v6/review', api_review)
    app.router.add_post('/api/v6/favorite', api_favorite)
    app.router.add_get('/api/v6/settings', api_settings)
    app.router.add_post('/api/v6/settings', api_settings)
    app.router.add_post('/api/v6/quiz', api_quiz)
    app.router.add_post('/api/v6/skill', api_skill)
    app.router.add_post('/api/v6/time', api_time)
    app.router.add_get('/api/v6/word/{word_id}/enrich', api_enrich)
    app.router.add_get('/api/v6/word/{word_id}/cached', api_enrich_cached)
    app.router.add_get('/api/v6/backup', api_backup)
    app.router.add_post('/api/v6/backup', api_backup)
