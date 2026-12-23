import asyncio
import json

from aiohttp import web

from system import config, tts, words, words_audio
from system.i18n import tr
from system.live_webapp import _current_user, _json_body

_NO_CACHE = {'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', 'Pragma': 'no-cache', 'Expires': '0'}


def _guard(fn):
    async def run(request):
        try:
            uid = int(_current_user(request)['id'])
            out = await fn(request, uid)
            return out if isinstance(out, web.Response) else web.json_response({'ok': True, **out}, headers=_NO_CACHE)
        except web.HTTPException:
            raise
        except ValueError:
            return web.json_response({'ok': False, 'message': tr('bot.live_web.bad_data')}, status=400)
        except Exception:
            config.logger.exception('[Words] api')
            return web.json_response({'ok': False, 'message': tr('bot.words.failed')}, status=500)
    return run


async def state(request, uid):
    return await asyncio.to_thread(words.state, uid)


async def answer(request, uid):
    data = await _json_body(request)
    row = await asyncio.to_thread(words.answer, uid, str(data.get('word_id') or ''), str(data.get('grade') or ''), str(data.get('mode') or 'card'))
    return {'record': row, 'session': await asyncio.to_thread(words.session, uid)}


async def favorite(request, uid):
    data = await _json_body(request)
    return {'record': await asyncio.to_thread(words.favorite, uid, str(data.get('word_id') or ''), data.get('on') is True)}


async def settings(request, uid):
    if request.method == 'GET':
        return {'settings': await asyncio.to_thread(words.settings, uid)}
    data = await _json_body(request)
    saved = await asyncio.to_thread(words.update_settings, uid, data.get('daily_goal'), data.get('remind'), data.get('remind_at'))
    return {'settings': saved, 'session': await asyncio.to_thread(words.session, uid)}


async def audio_catalog(request, uid):
    return {'gap_ms': words_audio.GAP_MS, 'lead_ms': words_audio.LEAD_MS, 'tail_ms': words_audio.TAIL_MS, 'locales': await asyncio.to_thread(words_audio.catalog)}


async def audio_part(request, uid):
    data = await _json_body(request)
    ask = await asyncio.to_thread(words_audio.part_request, data.get('key'), data.get('start'), data.get('count'))
    try:
        wav, voice = await asyncio.to_thread(tts.synthesize, *ask['args'])
    except tts.TTSExhaustedError as exc:
        config.logger.warning('[Words] audio %s: %s', data.get('key'), exc)
        return {'state': 'exhausted'}
    built = await asyncio.to_thread(words_audio.split_words, wav, ask['texts'])
    if not built:
        config.logger.warning('[Words] audio %s: không tách được %s+%s', data.get('key'), data.get('start'), data.get('count'))
        return {'state': 'unsplit'}
    return web.Response(body=built[0], headers={**_NO_CACHE, 'Content-Type': 'audio/wav', 'X-Word-Audio': json.dumps({'state': 'done', 'ids': ask['ids'], 'segs': built[1], 'voice': voice})})


def add_routes(app):
    r = app.router
    r.add_get('/api/words/state', _guard(state))
    r.add_post('/api/words/answer', _guard(answer))
    r.add_post('/api/words/favorite', _guard(favorite))
    r.add_get('/api/words/settings', _guard(settings))
    r.add_post('/api/words/settings', _guard(settings))
    r.add_get('/api/words/audio/catalog', _guard(audio_catalog))
    r.add_post('/api/words/audio/part', _guard(audio_part))
