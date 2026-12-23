import asyncio
import json

from aiohttp import web

from system import config, tts, vocab6000_audio as la
from system.live_webapp import _json_body
from system.vocab6000_web import _NO_CACHE, _err, _user


async def api_catalog(request):
    uid = _user(request)
    await asyncio.to_thread(la.drop_day_audio)
    accent = await asyncio.to_thread(la.accent_of, uid)
    topics = await asyncio.to_thread(la.catalog)
    return web.json_response({'ok': True, 'accent': accent, 'part': la.PART_WORDS, 'gap_ms': la.GAP_MS, 'lead_ms': la.LEAD_MS, 'tail_ms': la.TAIL_MS,
                              'topics': topics}, headers=_NO_CACHE)


async def api_part(request):
    _user(request)
    data = await _json_body(request)
    try:
        req = await asyncio.to_thread(la.part_request, data.get('key'), data.get('start'), data.get('count'))
    except (TypeError, ValueError) as exc:
        return _err(400, str(exc) or 'invalid')
    try:
        wav, voice = await asyncio.to_thread(tts.synthesize, *req['args'])
    except tts.TTSExhaustedError as exc:
        config.logger.warning('[Vocab6000] topic audio %s: %s', data.get('key'), exc)
        return web.json_response({'ok': True, 'state': 'exhausted'}, headers=_NO_CACHE)
    built = await asyncio.to_thread(la.split_words, wav, req['words'])
    if not built:
        config.logger.warning('[Vocab6000] topic audio %s: không tách được từng từ %s+%s', data.get('key'), data.get('start'), data.get('count'))
        return web.json_response({'ok': True, 'state': 'unsplit'}, headers=_NO_CACHE)
    return web.Response(body=built[0], headers={**_NO_CACHE, 'Content-Type': 'audio/wav', 'X-Word-Audio': json.dumps({'state': 'done', 'ids': req['ids'], 'segs': built[1], 'voice': voice})})


async def api_word(request):
    uid = _user(request)
    found = await asyncio.to_thread(la.spoken, str(request.match_info.get('word_id') or ''))
    if not found:
        return _err(404, 'not_found')
    return web.json_response({'ok': True, 'accent': await asyncio.to_thread(la.accent_of, uid), **found}, headers=_NO_CACHE)


def _guard(fn):
    async def run(request):
        try:
            return await fn(request)
        except web.HTTPException:
            raise
        except Exception:
            config.logger.exception('[Vocab6000] topic audio api error')
            return _err(500, 'topic_audio_error')
    return run


def add_routes(app):
    r = app.router
    r.add_get('/api/v6/topic_audio/catalog', _guard(api_catalog))
    r.add_post('/api/v6/topic_audio/part', _guard(api_part))
    r.add_get('/api/v6/topic_audio/word/{word_id}', _guard(api_word))
