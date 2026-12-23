import asyncio

from aiohttp import web

from system import community_library as cl, config
from system.i18n import tr
from system.live_webapp import _current_user, _json_body

_NO_CACHE = {'Cache-Control': 'no-store'}
_MAX = 600 * 1024


def _guard(fn):
    async def run(request):
        try:
            uid = int(_current_user(request)['id'])
            return web.json_response({'ok': True, **await fn(await _json_body(request, _MAX), uid)}, headers=_NO_CACHE)
        except web.HTTPException:
            raise
        except ValueError:
            return web.json_response({'ok': False, 'error': 'invalid_content', 'message': tr('bot.live_web.bad_data')}, status=400)
        except Exception:
            config.logger.exception('[Community] api')
            return web.json_response({'ok': False, 'error': 'internal', 'message': tr('bot.words.failed')}, status=500)
    return run


async def pack(data, uid):
    names = await asyncio.to_thread(cl.learner_names, uid)
    payload, reason = await asyncio.to_thread(cl.pack, data.get('lesson'), str(data.get('support') or ''), names)
    return {'payload': payload, 'reason': reason}


async def unpack(data, uid):
    return {'lesson': await asyncio.to_thread(cl.unpack, data.get('id'), data.get('content'), data.get('texts'), str(data.get('support') or ''), data.get('version') or 1)}


def add_routes(app):
    app.router.add_post('/api/community/pack', _guard(pack))
    app.router.add_post('/api/community/unpack', _guard(unpack))
