import asyncio
import re

from aiohttp import web

from system import config, i18n, language, learning_hub as hub
from system.live_webapp import _current_user, _json_body

_NO_CACHE = {'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', 'Pragma': 'no-cache', 'Expires': '0'}
_MAX_EVENT_BODY = 16 * 1024
_MAX_STATE_BODY = 96 * 1024


def _uid(request):
    return int(_current_user(request)['id'])


def _ok(data, status=200):
    return web.json_response(data, status=status, headers=_NO_CACHE)


def _bad(exc):
    return web.json_response(exc.as_dict(), status=400, headers=_NO_CACHE)


def _fail(tag, message):
    config.logger.exception('[LearningHub] %s error', tag)
    return web.json_response({'ok': False, 'error': 'internal', 'message': message}, status=500, headers=_NO_CACHE)


def _int_q(request, name, default, lo, hi):
    try:
        return max(lo, min(hi, int(request.query.get(name, default))))
    except (TypeError, ValueError):
        return default


async def _guard(tag, message, fn):
    try:
        return await fn()
    except hub.LearningHubError as exc:
        return _bad(exc)
    except web.HTTPException as exc:
        return web.json_response({'ok': False, 'error': 'bad_request', 'message': exc.text or i18n.tr('bot.hub.bad_request')}, status=exc.status)
    except Exception:
        return _fail(tag, message)


async def activity_api(request):
    async def run():
        data = await _json_body(request, _MAX_EVENT_BODY)
        return _ok(await asyncio.to_thread(hub.record_activity, _uid(request), data))
    return await _guard('activity', i18n.tr('bot.hub.activity'), run)


async def state_api(request):
    async def run():
        data = await _json_body(request, _MAX_STATE_BODY)
        return _ok(await asyncio.to_thread(hub.save_module_state, _uid(request), data.get('module'), data))
    return await _guard('state', i18n.tr('bot.hub.state'), run)


async def overview_api(request):
    async def run():
        return _ok(await asyncio.to_thread(hub.get_overview, _uid(request), _int_q(request, 'days', 7, 1, 90)))
    return await _guard('overview', i18n.tr('bot.hub.overview'), run)


async def review_api(request):
    async def run():
        return _ok(await asyncio.to_thread(hub.get_review_queue, _uid(request), _int_q(request, 'limit', 50, 1, 200)))
    return await _guard('review', i18n.tr('bot.hub.review'), run)


async def report_api(request):
    async def run():
        return _ok(await asyncio.to_thread(hub.get_report, _uid(request), _int_q(request, 'days', 7, 7, 30)))
    return await _guard('report', i18n.tr('bot.hub.report'), run)


async def plan_get_api(request):
    async def run():
        return _ok(await asyncio.to_thread(hub.get_daily_plan, _uid(request)))
    return await _guard('plan', i18n.tr('bot.hub.plan_read'), run)


async def plan_post_api(request):
    async def run():
        data = await _json_body(request)
        action = str(data.get('action') or 'ensure')
        if action not in ('ensure', 'rebuild'):
            raise hub.LearningHubError('invalid_action', 'action phải là ensure hoặc rebuild', 'action')
        minutes = data.get('daily_minutes')
        out = await asyncio.to_thread(hub.build_daily_plan, _uid(request), None, minutes, action == 'rebuild')
        return _ok(out)
    return await _guard('plan', i18n.tr('bot.hub.plan_build'), run)


async def task_api(request):
    async def run():
        data = await _json_body(request)
        return _ok(await asyncio.to_thread(hub.update_task_status, _uid(request), data.get('task_id'), data.get('status'),
                                           str(data.get('completed_event_id') or '')))
    return await _guard('task', i18n.tr('bot.hub.task'), run)


async def settings_api(request):
    async def run():
        uid = _uid(request)
        if request.method == 'POST':
            data = await _json_body(request)
            return _ok({'ok': True, 'settings': await asyncio.to_thread(hub.set_plan_settings, uid, data)})
        return _ok({'ok': True, 'settings': await asyncio.to_thread(hub.get_plan_settings, uid)})
    return await _guard('settings', i18n.tr('bot.hub.settings'), run)


_CEFR_RX = re.compile(r'\b(A1|A2|B1|B2|C1|C2)\b')
_NUM_RX = re.compile(r'\d+')


def _fallback_explain(plan):
    p = plan.get('plan') or {}
    tasks = [t for t in plan.get('tasks') or [] if t['status'] in ('pending', 'in_progress')]
    if not p:
        return i18n.tr('bot.hub.no_plan')
    if not tasks:
        return i18n.tr('bot.hub.plan_done')
    first = tasks[0]
    return (p.get('summary') or '') + i18n.tr('bot.hub.start_with', title=first['title'])


def _valid_ai_text(text, allowed_text):
    t = re.sub(r'\s+', ' ', str(text or '')).strip().strip('"')
    if not (20 <= len(t) <= 600):
        return None
    allowed_lv = set(_CEFR_RX.findall(allowed_text))
    allowed_num = set(_NUM_RX.findall(allowed_text))
    if any(lv not in allowed_lv for lv in _CEFR_RX.findall(t)) or any(n not in allowed_num for n in _NUM_RX.findall(t)):
        return None
    return t


async def explain_api(request):
    async def run():
        uid = _uid(request)
        plan = await asyncio.to_thread(hub.get_daily_plan, uid)
        fallback = _fallback_explain(plan)
        if not plan.get('plan'):
            return _ok({'ok': True, 'source': 'template', 'text': fallback})
        student = await asyncio.to_thread(hub._student, uid)
        lines = [f"- {t['title']} ({t['estimated_minutes']} min; reason: {t['target'].get('why', '')})"
                 for t in plan['tasks'] if t['status'] in ('pending', 'in_progress')][:5]
        facts = (f"Level chosen by the learner: {student.get('level') or 'A1'}; goal: {language.goal_en(student) if student.get('goal') else 'not set'}.\n"
                 f"Today's plan ({plan['plan']['daily_minutes']} min):\n" + '\n'.join(lines))
        ctx = language.language_context(student)
        s = 'simple Spanish' if language.support_is_target(ctx) else ctx['support_name_en']
        prompt = (f'You are an English-learning assistant for {language.learner_phrase(ctx)}. Using ONLY the data below, write 2-3 '
                  f'sentences in natural {s} that briefly explain why this plan makes sense, plus one encouraging line. Do NOT add new '
                  'activities, do NOT mention scores, do NOT assess the level, do NOT use any number or level code that is not in the '
                  'data. Return only the paragraph.\n\n' + facts)
        try:
            from system import ai
            raw = await asyncio.to_thread(ai.generate, prompt, 30, profile='lite', max_output_tokens=300)
            text = _valid_ai_text(raw, facts)
        except Exception as exc:
            config.logger.info('[LearningHub] explain fallback: %s', type(exc).__name__)
            text = None
        if not text:
            return _ok({'ok': True, 'source': 'template', 'text': fallback})
        return _ok({'ok': True, 'source': 'ai', 'text': text})
    return await _guard('explain', i18n.tr('bot.hub.explain'), run)


def add_routes(app):
    app.router.add_post('/api/learning/activity', activity_api)
    app.router.add_post('/api/learning/state', state_api)
    app.router.add_get('/api/learning/overview', overview_api)
    app.router.add_get('/api/learning/review', review_api)
    app.router.add_get('/api/learning/report', report_api)
    app.router.add_get('/api/learning/plan', plan_get_api)
    app.router.add_post('/api/learning/plan', plan_post_api)
    app.router.add_post('/api/learning/plan/task', task_api)
    app.router.add_post('/api/learning/plan/explain', explain_api)
    app.router.add_get('/api/learning/settings', settings_api)
    app.router.add_post('/api/learning/settings', settings_api)
