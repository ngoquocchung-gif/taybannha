import asyncio
import base64
import re

from aiohttp import web

from system import community_library as cl, config, i18n, language
from system.live_webapp import _json_body

_NO_CACHE = {'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', 'Pragma': 'no-cache', 'Expires': '0'}
_MAX_SMALL = 16 * 1024
_MAX_CONTENT = 400 * 1024
_REF = re.compile(r'^(vip|practice|exam|grammar|wa|shared):[\w:.\-]{1,100}$')


def _ok(data=None, status=200):
    out = {'ok': True}
    out.update(data or {})
    return web.json_response(out, status=status, headers=_NO_CACHE)


def _err(error, message='', status=400):
    return web.json_response({'ok': False, 'error': error, 'message': message}, status=status, headers=_NO_CACHE)


async def _guard(tag, fn):
    try:
        return await fn()
    except ValueError as exc:
        return _err('invalid_request', str(exc)[:200])
    except web.HTTPException as exc:
        return _err('invalid_request', exc.text or '', exc.status)
    except Exception as exc:
        config.logger.exception('[Community] %s error: %s', tag, exc)
        return _err('internal', i18n.tr('cl.err_internal', _ns='app'), 500)


async def state_api(request):
    async def run():
        return _ok({'consent': await asyncio.to_thread(cl.consent), 'summary': await asyncio.to_thread(cl.summary),
                    'content_types': list(cl.CONTENT_TYPES), 'resources': {k: list(v) for k, v in cl.RESOURCES.items()},
                    'support_lang': language.language_context().get('support'), 'statuses': list(cl.STATUSES)})
    return await _guard('state', run)


async def outbox_api(request):
    async def run():
        try:
            limit = int(request.query.get('limit') or 5)
        except (TypeError, ValueError):
            limit = 5
        rows = await asyncio.to_thread(cl.due, limit)
        return _ok({'items': [{'id': r['id'], 'kind': r['kind'], 'local_ref': r['local_ref'], 'payload': r['payload']} for r in rows]})
    return await _guard('outbox', run)


async def outbox_result_api(request):
    async def run():
        data = await _json_body(request, _MAX_SMALL)
        row = await asyncio.to_thread(cl.record_result, int(data.get('id') or 0), data.get('result') or {})
        if not row:
            return _err('not_found', '', 404)
        row.pop('payload', None)
        return _ok({'item': row})
    return await _guard('outbox_result', run)


async def audio_outbox_api(request):
    async def run():
        try:
            limit = int(request.query.get('limit') or 2)
        except (TypeError, ValueError):
            limit = 2
        return _ok({'items': await asyncio.to_thread(cl.audio_due, max(1, min(4, limit)))})
    return await _guard('audio_outbox', run)


async def audio_result_api(request):
    async def run():
        data = await _json_body(request, _MAX_SMALL)
        row = await asyncio.to_thread(cl.record_audio_result, int(data.get('id') or 0), data.get('result') or {})
        if not row:
            return _err('not_found', '', 404)
        return _ok({'item': row})
    return await _guard('audio_result', run)


async def enqueue_api(request):
    async def run():
        data = await _json_body(request, _MAX_CONTENT)
        ref = str(data.get('local_ref') or '')
        if not _REF.match(ref):
            raise ValueError('local_ref')
        support = data.get('support_lang') or language.language_context().get('support')
        res = await asyncio.to_thread(cl.offer, ref, str(data.get('content_type') or ''), data.get('content'), data.get('cefr'), support,
                                      title=str(data.get('title') or ''), category=str(data.get('category') or ''),
                                      topic=str(data.get('topic') or ''), quality=data.get('quality_score') or 0)
        return _ok({**{k: v for k, v in res.items() if k != 'ok'}, 'eligible': bool(res.get('ok'))})
    return await _guard('enqueue', run)


async def retry_api(request):
    async def run():
        data = await _json_body(request, _MAX_SMALL)
        row = await asyncio.to_thread(cl.retry, str(data.get('local_ref') or ''))
        if not row:
            return _err('not_found', '', 404)
        row.pop('payload', None)
        return _ok({'item': row})
    return await _guard('retry', run)


async def downloaded_api(request):
    async def run():
        data = await _json_body(request, _MAX_SMALL)
        row = await asyncio.to_thread(cl.record_download, data)
        row.pop('payload', None)
        return _ok({'item': row})
    return await _guard('downloaded', run)


async def items_api(request):
    async def run():
        origin = str(request.query.get('origin') or '')
        return _ok({'items': await asyncio.to_thread(cl.items, origin or None)})
    return await _guard('items', run)


async def check_api(request):
    async def run():
        data = await _json_body(request, _MAX_CONTENT)
        support = data.get('support_lang') or language.language_context().get('support')
        payload, reason = await asyncio.to_thread(cl.master_payload, str(data.get('content_type') or ''), data.get('content'), data.get('cefr'), support,
                                                  str(data.get('title') or ''), names=cl.names_to_hide())
        return _ok({'eligible': bool(payload), 'reason': reason})
    return await _guard('check', run)


async def image_api(request):
    async def run():
        data = await _json_body(request, _MAX_CONTENT)
        lesson = data.get('lesson')
        if not isinstance(lesson, dict):
            raise ValueError('lesson')
        from system import image as image_service, vip_lesson
        prompt = str(data.get('image_prompt') or '').strip()[:2000] or vip_lesson.image_prompt({'imageScene': str(lesson.get('imageScene') or lesson.get('title') or '')[:300]})
        try:
            raw = await asyncio.wait_for(asyncio.to_thread(image_service.generate_image, prompt), timeout=config.VIP_LESSON_IMAGE_TIMEOUT_SEC)
        except asyncio.TimeoutError:
            return _err('image_failed', i18n.tr('bot.lesson_web.img_timeout', sec=config.VIP_LESSON_IMAGE_TIMEOUT_SEC), 502)
        except Exception as exc:
            msg = i18n.tr('bot.lesson_web.img_not_configured') if 'CLOUDFLARE_API_TOKEN' in str(exc) else i18n.tr('bot.lesson_web.img_service', e=vip_lesson.clean_text(exc, 240))
            return _err('image_failed', msg, 502)
        try:
            mime, _ = vip_lesson.check_image(raw)
        except ValueError as exc:
            return _err('image_failed', str(exc)[:200], 502)
        return _ok({'mime': mime, 'data': base64.b64encode(raw).decode('ascii')})
    return await _guard('image', run)


async def vocab_import_api(request):
    async def run():
        data = await _json_body(request, 128 * 1024)
        from system import vocab6000_l10n
        n = await asyncio.to_thread(vocab6000_l10n.import_entries, data.get('lang'), data.get('items') or {})
        return _ok({'imported': n})
    return await _guard('vocab_import', run)


def add_routes(app):
    r = app.router
    r.add_get('/api/community/state', state_api)
    r.add_get('/api/community/outbox', outbox_api)
    r.add_post('/api/community/outbox/result', outbox_result_api)
    r.add_get('/api/community/audio_outbox', audio_outbox_api)
    r.add_post('/api/community/audio_outbox/result', audio_result_api)
    r.add_post('/api/community/enqueue', enqueue_api)
    r.add_post('/api/community/retry', retry_api)
    r.add_post('/api/community/downloaded', downloaded_api)
    r.add_get('/api/community/items', items_api)
    r.add_post('/api/community/check', check_api)
    r.add_post('/api/community/vocab/import', vocab_import_api)
    r.add_post('/api/community/image', image_api)
