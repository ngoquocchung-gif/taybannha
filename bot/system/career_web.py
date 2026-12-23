import asyncio

from aiohttp import web

from system import career, config
from system.i18n import tr
from system.live_webapp import _current_user, _json_body

_NO_CACHE = {'Cache-Control': 'no-store'}


def _route(fn, paid=True):
    async def run(request):
        try:
            uid = int(_current_user(request)['id'])
            if paid and request.headers.get('x-vz-pro') != '1':
                return web.json_response({'ok': False, 'pro_required': True, 'feature': 'career', 'message': tr('bot.career.locked')}, status=402, headers=_NO_CACHE)
            data = await _json_body(request) if request.method == 'POST' else request.query
            return web.json_response({'ok': True, **await asyncio.to_thread(fn, uid, data)}, headers=_NO_CACHE)
        except web.HTTPException:
            raise
        except ValueError:
            return web.json_response({'ok': False, 'message': tr('bot.live_web.bad_data')}, status=400)
        except Exception:
            config.logger.exception('[Career] api')
            return web.json_response({'ok': False, 'message': tr('bot.career.failed')}, status=500)
    return run


def add_routes(app):
    app.router.add_get('/api/career/state', _route(lambda uid, data: career.state(uid)))
    app.router.add_get('/api/career/lesson', _route(lambda uid, data: {'lesson': career.lesson(data.get('id'))}))
    app.router.add_get('/api/career/review', _route(lambda uid, data: career.review(uid)))
    app.router.add_post('/api/career/attempt', _route(career.attempt))
    app.router.add_post('/api/career/complete', _route(lambda uid, data: career.complete(uid, data.get('lesson_id'))))
    app.router.add_get('/api/career/history', _route(lambda uid, data: career.history(uid), paid=False))
