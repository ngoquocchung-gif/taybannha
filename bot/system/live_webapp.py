import re
import json
import time
import asyncio
import secrets
from collections import defaultdict

from aiohttp import web

from system import billing, config, learner, lesson_factory, image as image_service, live_teacher, i18n
from system import vip_lesson, voice_catalog
from system import teacher_memory as tm, transcript_analysis, translator_history

WEBAPP_ROOT = config.ROOT / 'webapp'
_VIP_SUBMIT_LOCKS = defaultdict(asyncio.Lock)
_VIP_LOCK_USERS = defaultdict(int)


class _vip_job_lock:

    def __init__(self, job_id):
        self.job_id = job_id

    async def __aenter__(self):
        _VIP_LOCK_USERS[self.job_id] += 1
        try:
            await _VIP_SUBMIT_LOCKS[self.job_id].acquire()
        except BaseException:
            self._leave()
            raise

    async def __aexit__(self, *exc):
        _VIP_SUBMIT_LOCKS[self.job_id].release()
        self._leave()

    def _leave(self):
        _VIP_LOCK_USERS[self.job_id] -= 1
        if _VIP_LOCK_USERS[self.job_id] <= 0:
            _VIP_LOCK_USERS.pop(self.job_id, None)
            _VIP_SUBMIT_LOCKS.pop(self.job_id, None)
_NO_CACHE = {'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', 'Pragma': 'no-cache', 'Expires': '0'}
_MAX_TOOL_BODY = 64 * 1024
_MAX_END_BODY = 256 * 1024
_BACKGROUND_TASKS: set = set()
_APP_TO_TEACHER_SKILL = {'vocabulary': 'vocabulary_knowledge', 'grammar': 'grammar_accuracy', 'listening': 'listening',
                         'speaking': 'speaking_fluency', 'writing': 'writing'}
_SKILL_ERROR_TYPE = {'vocabulary': 'word_choice', 'grammar': 'grammar', 'listening': 'listening_comprehension',
                     'speaking': 'other', 'writing': 'grammar'}


def _json_http_error(status: int, message: str):
    return web.json_response({'ok': False, 'message': message}, status=status, content_type='application/json')


def _current_user(request=None):
    return {'id': config.LOCAL_USER_ID, 'first_name': config.LOCAL_USER_NAME or 'Bạn', 'language_code': 'vi'}


async def _json_body(request, limit=_MAX_TOOL_BODY):
    length = request.content_length
    if length is not None and length > limit:
        raise web.HTTPBadRequest(text=i18n.tr('bot.lesson_web.req_too_big'))
    try:
        data = await request.json()
    except Exception:
        raise web.HTTPBadRequest(text=i18n.tr('bot.lesson_web.bad_json'))
    if not isinstance(data, dict):
        raise web.HTTPBadRequest(text=i18n.tr('bot.lesson_web.bad_json'))
    return data


async def interpreter_page(request):
    return web.FileResponse(WEBAPP_ROOT / 'interprete.html', headers=_NO_CACHE)


def live_interpreter_script(request):
    return web.FileResponse(WEBAPP_ROOT / 'live_interpreter.js', headers={**_NO_CACHE, 'Content-Type': 'application/javascript; charset=utf-8'})


async def translator_start_api(request):
    try:
        user = _current_user(request)
        if not billing.is_vip(int(user['id'])):
            return web.json_response({'ok': False, 'message': i18n.tr('bot.lesson_web.vip_only')}, status=403)
        if not config.LIVE_TRANSLATION_ENABLED:
            return web.json_response({'ok': False, 'message': i18n.tr('bot.live_web.translator_off')}, status=403)
        return web.json_response({'ok': True, 'session_id': 'tr-%d-%s' % (int(time.time() * 1000), secrets.token_hex(4)),
                                  'model': config.GEMINI_LIVE_TRANSLATE_MODEL, 'tuning': config.LIVE_INTERPRETER_TUNING}, headers=_NO_CACHE)
    except web.HTTPException as exc:
        return _json_http_error(exc.status, exc.text or i18n.tr('bot.live_web.no_user'))


async def translator_end_api(request):
    try:
        _current_user(request)
        data = await _json_body(request, limit=4096)
        return web.json_response({'ok': True, 'session_id': str(data.get('session_id') or '')[:100]}, headers=_NO_CACHE)
    except web.HTTPException as exc:
        return _json_http_error(exc.status, exc.text or i18n.tr('bot.live_web.bad_data'))


async def translator_history_api(request):
    try:
        user = _current_user(request)
        user_id = int(user['id'])
        if not billing.is_vip(user_id):
            return web.json_response({'ok': False, 'message': i18n.tr('bot.lesson_web.vip_only')}, status=403)
        if request.method == 'GET':
            return web.json_response({'ok': True, 'sessions': await asyncio.to_thread(translator_history.list_sessions, user_id)}, headers=_NO_CACHE)
        data = await _json_body(request, limit=1024 * 1024)
        session_id = str(data.get('session_id') or '')[:64]
        if data.get('delete') is True:
            if not session_id and data.get('all') is not True:
                return _json_http_error(400, i18n.tr('bot.live_web.bad_data'))
            return web.json_response({'ok': True, 'deleted': await asyncio.to_thread(translator_history.delete_sessions, user_id, session_id)})
        segments = data.get('segments') if isinstance(data.get('segments'), list) else []
        if len(segments) > translator_history.MAX_SEGMENTS:
            return _json_http_error(400, i18n.tr('bot.live_web.max_segments', n=translator_history.MAX_SEGMENTS))
        return web.json_response({'ok': True, **await asyncio.to_thread(translator_history.save_session, user_id, segments, session_id)})
    except web.HTTPException as exc:
        return _json_http_error(exc.status, exc.text or i18n.tr('bot.live_web.no_user'))
    except Exception as exc:
        config.logger.exception('[TranslatorHistory] error: %s', exc)
        return web.json_response({'ok': False, 'message': i18n.tr('bot.live_web.history_save')}, status=500)


def api_key_page(request):
    return web.FileResponse(WEBAPP_ROOT / 'api-key.html', headers={'Cache-Control':'no-store, no-cache, must-revalidate, max-age=0','Pragma':'no-cache','Expires':'0'})


async def vip_teacher_tool(request):
    try:
        user = _current_user(request)
        user_id = int(user['id'])
        if not billing.is_vip(user_id):
            return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.vip_only')}, status=403)
        data = await _json_body(request)
        name = str(data.get('name') or '').strip()[:60]
        args = data.get('args') or {}
        if not isinstance(args, dict):
            args = {}
        if name in live_teacher.TOOL_KIND or name in live_teacher.ALIASES:
            result = await asyncio.to_thread(
                live_teacher.handle_tool, user_id, data.get('session_id'), name, args,
                first_name=str(user.get('first_name') or ''), call_id=str(data.get('call_id') or ''),
            )
            return web.json_response({'ok': True, 'result': result})
        return _json_http_error(400, i18n.tr('bot.live_web.tool_unsupported', name=name))
    except web.HTTPException as exc:
        return _json_http_error(exc.status, exc.text or i18n.tr('bot.lesson_web.auth_fail'))
    except Exception as exc:
        config.logger.exception('[VipTeacherTool] error: %s', exc)
        return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.unexpected')}, status=500)


def _with_teacher(request, client_context):
    cc = dict(client_context) if isinstance(client_context, dict) else {}
    raw = ''
    try:
        for k, v in (getattr(request, 'headers', None) or {}).items():
            if str(k).lower() == 'x-app-teacher':
                raw = str(v or '').strip()[:40]
                break
    except Exception:
        raw = ''
    if raw and not cc.get('teacher'):
        key, _, voice = raw.partition(':')
        cc['teacher'] = key.strip()[:10]
        if voice and not cc.get('voice'):
            cc['voice'] = voice.strip()[:24]
    return cc or None


async def vip_teacher_live_setup(request):
    try:
        user = _current_user(request)
        user_id = int(user['id'])
        if not billing.is_vip(user_id):
            return web.json_response({'ok': False, 'message': i18n.tr('bot.lesson_web.vip_only')}, status=403)
        try:
            data = await request.json()
        except Exception:
            data = {}
        channel = str(data.get('channel') or 'teacher_live').strip()[:30]
        focus = str(data.get('focus') or '').strip()[:20]
        client_context = _with_teacher(request, data.get('client_context') if isinstance(data.get('client_context'), dict) else None)
        model_candidates = data.get('model_candidates') if isinstance(data.get('model_candidates'), list) else []
        model_candidates = [str(item)[:120] for item in model_candidates[:30]]
        payload = await asyncio.to_thread(
            live_teacher.build_live_setup, user_id, channel,
            first_name=str(user.get('first_name') or ''), client_context=client_context, focus=focus,
            model_candidates=model_candidates,
        )
        return web.json_response({'ok': True, **payload}, headers=_NO_CACHE)
    except web.HTTPException as exc:
        return _json_http_error(exc.status, exc.text or i18n.tr('bot.live_web.no_user'))
    except Exception as exc:
        config.logger.exception('[VipTeacherLiveSetup] error: %s', exc)
        reason = str(exc).strip() if isinstance(exc, RuntimeError) else ''
        return web.json_response({'ok': False, 'message': reason[:300] or i18n.tr('bot.live_web.live_prepare')}, status=500)


async def vip_teacher_live_end(request):
    try:
        user = _current_user(request)
        user_id = int(user['id'])
        data = await _json_body(request, limit=_MAX_END_BODY)

        def _num(value):
            try:
                return max(0.0, float(value))
            except (TypeError, ValueError):
                return None
        view = await asyncio.to_thread(
            live_teacher.end_session, user_id, data.get('session_id'),
            reason=str(data.get('reason') or '')[:40], learner_turns=_num(data.get('learner_turns')),
            teacher_turns=_num(data.get('teacher_turns')), duration_sec=_num(data.get('duration_sec')),
        )
        if not view:
            return _json_http_error(404, i18n.tr('bot.live_web.no_session'))
        analysis = 'none'
        if isinstance(data.get('transcript'), list) and data.get('transcript'):
            analysis = 'not_vip'
            if billing.is_vip(user_id):
                try:
                    analysis = await asyncio.to_thread(transcript_analysis.queue, user_id, view['session_id'], data.get('transcript'))
                except Exception as exc:
                    config.logger.warning('[VipTeacherLiveEnd] transcript queue failed: %s', exc)
                    analysis = 'error'
                if analysis == 'queued':
                    task = asyncio.get_running_loop().create_task(transcript_analysis.process_async(user_id, view['session_id']))
                    _BACKGROUND_TASKS.add(task)
                    task.add_done_callback(_BACKGROUND_TASKS.discard)
        return web.json_response({'ok': True, 'session': view, 'analysis': analysis})
    except web.HTTPException as exc:
        return _json_http_error(exc.status, exc.text or i18n.tr('bot.live_web.no_user'))
    except Exception as exc:
        config.logger.exception('[VipTeacherLiveEnd] error: %s', exc)
        return web.json_response({'ok': False, 'message': i18n.tr('bot.live_web.end_save')}, status=500)


async def vip_teacher_session_analysis(request):
    try:
        user = _current_user(request)
        user_id = int(user['id'])
        data = await _json_body(request)
        try:
            session_id = int(data.get('session_id') or 0)
        except (TypeError, ValueError):
            return _json_http_error(400, i18n.tr('bot.live_web.bad_session_id'))
        result = await asyncio.to_thread(transcript_analysis.status, user_id, session_id)
        if result.get('status') == 'done':
            result['session'] = await asyncio.to_thread(lambda: tm.session_view(tm.get_session(user_id, session_id)))
        return web.json_response({'ok': True, 'session_id': session_id, **result}, headers=_NO_CACHE)
    except web.HTTPException as exc:
        return _json_http_error(exc.status, exc.text or i18n.tr('bot.live_web.no_user'))
    except Exception as exc:
        config.logger.exception('[VipTeacherSessionAnalysis] error: %s', exc)
        return web.json_response({'ok': False, 'message': i18n.tr('bot.live_web.analysis_read')}, status=500)


async def live_teacher_script(request):
    return web.FileResponse(WEBAPP_ROOT / 'live_teacher.js', headers={**_NO_CACHE, 'Content-Type': 'application/javascript; charset=utf-8'})


async def vip_lesson_core_script(request):
    return web.FileResponse(WEBAPP_ROOT/'vip_lesson_core.js',headers={'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store, no-cache, must-revalidate, max-age=0','Pragma':'no-cache','Expires':'0'})


def _vip_user(request, need_vip=True):
    user=_current_user(request)
    user_id=int(user['id'])
    if need_vip and not billing.is_vip(user_id):
        raise _VipRequired()
    return user_id


class _VipRequired(Exception):
    pass


def _vip_denied(message=None):
    return web.json_response({'ok':False,'vip':False,'error_code':'vip_required','message':message or i18n.tr('bot.lesson_web.ai_vip_only')},status=403)


def _vip_lesson_limits():
    return {'max_output_tokens':config.VIP_LESSON_MAX_OUTPUT_TOKENS,'text_timeout_ms':config.VIP_LESSON_TEXT_TIMEOUT_MS,
            'tts_timeout_ms':config.VIP_LESSON_TTS_TIMEOUT_MS,'max_gemini_calls':config.VIP_LESSON_MAX_GEMINI_CALLS,
            'keep_days':config.VIP_LESSON_KEEP_DAYS,'stale_minutes':config.VIP_LESSON_STALE_MINUTES}


def _vip_context_payload(row,spec,how=''):
    return {'ok':True,'job_id':row['job_id'],'level':row['level'],'status':row['status'],'topic':row.get('topic') or '',
            'reused':bool(how),'reuse_reason':how,'resumed':how=='resumed','attempts':int(row.get('attempts') or 0),
            'support':spec.get('support') or '','target_locale':spec.get('targetLocale') or '','prompt':row['prompt_text'],
            'models':_lesson_models('text'),'limits':_vip_lesson_limits()}


def _lesson_models(category):
    fallback=list(config.GEMINI_TEXT_MODELS if category=='text' else config.GEMINI_TTS_MODELS)
    try:
        from system import model_registry
        cat,profile=model_registry.feature_profile('lesson_create' if category=='text' else 'lesson_tts')
        return model_registry.pick(cat,profile) or fallback
    except Exception:
        return fallback


def _vip_result_payload(row,include_lesson=True):
    job=vip_lesson.public_job(row)
    out={'ok':True,'job_id':row['job_id'],'status':row['status'],'job':job,'image_status':job['image_status'],
         'image_url':('/api/vip/lesson/image?job_id='+row['job_id']) if job['image_status']=='READY' and vip_lesson.image_file(row) else '',
         'image_mime':row.get('image_mime') or 'image/png','image_error':job['image_error'],'keep_days':config.VIP_LESSON_KEEP_DAYS}
    if include_lesson:
        try: out['lesson']=json.loads(row.get('lesson_json') or 'null')
        except Exception: out['lesson']=None
    return out


async def _json_object(request):
    try: body=await request.json()
    except Exception: body={}
    return body if isinstance(body,dict) else {}


async def vip_lesson_context(request):
    try:
        user_id=_vip_user(request)
        body=await _json_object(request)
        topic=re.sub(r'\s+',' ',str(body.get('topic') or '')).strip()[:160]
        request_id=re.sub(r'[^0-9A-Za-z_\-]','',str(body.get('client_request_id') or ''))[:80]
        resume_job_id=str(body.get('resume_job_id') or '').strip()[:120]
        try: vip_lesson.cleanup()
        except Exception as exc: config.logger.warning('[VipLesson] cleanup skipped: %s',exc)
        existing,how=vip_lesson.find_reusable(user_id,topic,request_id,resume_job_id)
        if existing and vip_lesson.has_lesson(existing):
            out=_vip_result_payload(existing); out.update({'already_done':True,'reused':True,'reuse_reason':how})
            return web.json_response(out)
        if existing and str(existing.get('prompt_text') or '').strip():
            if existing['status']=='FAILED': vip_lesson.update_job(user_id,existing['job_id'],status='PENDING')
            config.logger.info('[VipLesson][Context] user=%s job=%s reused (%s)',user_id,existing['job_id'],how)
            return web.json_response(_vip_context_payload(vip_lesson.get_job(user_id,existing['job_id']),json.loads(existing['context_json']),how))
        level=str(body.get('level') or (learner.get_student(user_id) or {}).get('level') or 'A1').upper()
        prior=vip_lesson.recent_lessons(user_id)
        spec=lesson_factory.make_spec(level,topic,prior)
        prompt=lesson_factory.build_prompt(spec,prior,vip_lesson.difficulties(user_id))
        job_id=vip_lesson.create_job(user_id,spec['level'],topic,spec,prompt,request_id)
        config.logger.info('[VipLesson][Context] user=%s job=%s level=%s locale=%s support=%s',user_id,job_id,spec['level'],spec['targetLocale'],spec['support'])
        return web.json_response(_vip_context_payload(vip_lesson.get_job(user_id,job_id),spec))
    except _VipRequired:
        return _vip_denied()
    except web.HTTPException as exc:
        return _json_http_error(exc.status,exc.text or i18n.tr('bot.lesson_web.auth_fail'))
    except Exception as exc:
        config.logger.exception('[VipLesson] context error: %s',exc)
        return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.prepare_fail')},status=500)


async def vip_lesson_localize(request):
    try:
        _vip_user(request)
        body=await _json_object(request)
        lesson,support=body.get('lesson'),str(body.get('support') or '')
        if not lesson_factory.can_localize(lesson,support):
            return web.json_response({'ok':False,'error_code':'bad_request','message':i18n.tr('bot.lesson_web.vz.localize_no')},status=400)
        if 'data' not in body:
            return web.json_response({'ok':True,'prompt':lesson_factory.localize_prompt(lesson,support),'models':_lesson_models('text'),'limits':_vip_lesson_limits()})
        ok,reason,fresh=lesson_factory.apply_localization(lesson,support,body.get('data'))
        if not ok:
            config.logger.warning('[VipLesson][Localize] rejected lesson=%s support=%s reason=%s',str(lesson.get('lessonId'))[:40],support,reason)
            return web.json_response({'ok':False,'error_code':'validation_failed','message':i18n.tr('bot.lesson_web.vz.localize_bad')},status=422)
        return web.json_response({'ok':True,'lesson':fresh})
    except _VipRequired:
        return _vip_denied()
    except web.HTTPException as exc:
        return _json_http_error(exc.status,exc.text or i18n.tr('bot.lesson_web.auth_fail'))
    except Exception as exc:
        config.logger.exception('[VipLesson] localize error: %s',exc)
        return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.vz.localize_bad')},status=500)


async def vip_lesson_status(request):
    try:
        user_id=_vip_user(request,need_vip=False)
        job_id=str(request.query.get('job_id') or '').strip()
        if not job_id:
            return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.missing_job')},status=400)
        row=vip_lesson.get_job(user_id,job_id)
        if not row:
            return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.job_missing')},status=404)
        return web.json_response({'ok':True,'job':vip_lesson.public_job(row)})
    except web.HTTPException as exc:
        return _json_http_error(exc.status,exc.text or i18n.tr('bot.lesson_web.auth_fail'))
    except Exception as exc:
        config.logger.exception('[VipLesson] status error: %s',exc)
        return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.status_read')},status=500)


async def vip_lesson_stage(request):
    try:
        user_id=_vip_user(request)
        try: body=await request.json()
        except Exception: body={}
        job_id=str(body.get('job_id') or '').strip()
        stage=str(body.get('stage') or '').strip().upper()
        row=vip_lesson.get_job(user_id,job_id) if job_id else None
        if not row:
            return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.job_missing')},status=404)
        if stage not in ('GENERATING','FAILED'):
            return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.bad_status')},status=400)
        if vip_lesson.has_lesson(row) or row['status'] in ('VALIDATING','GENERATING_IMAGE','DONE'):
            return web.json_response({'ok':True,'job':vip_lesson.public_job(row),'ignored':True})
        fields={'status':stage,'model':str(body.get('model') or row.get('model') or '')[:80]}
        if stage=='FAILED':
            fields['error']=vip_lesson.clean_text(body.get('error') or 'unknown')
            fields['failed_step']=re.sub(r'[^a-z_]','',str(body.get('failed_step') or 'generate').lower())[:24] or 'generate'
            config.logger.warning('[VipLesson][Failed] user=%s job=%s step=%s error=%s',user_id,job_id,fields['failed_step'],fields['error'])
        else:
            fields['error']=''; fields['failed_step']=''
        vip_lesson.update_job(user_id,job_id,**fields)
        return web.json_response({'ok':True,'job':vip_lesson.public_job(vip_lesson.get_job(user_id,job_id))})
    except _VipRequired:
        return _vip_denied(i18n.tr('bot.lesson_web.vip_inactive'))
    except web.HTTPException as exc:
        return _json_http_error(exc.status,exc.text or i18n.tr('bot.lesson_web.auth_fail'))
    except Exception as exc:
        config.logger.exception('[VipLesson] stage error: %s',exc)
        return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.status_update')},status=500)


async def _vip_generate_image(user_id,job_id,prompt):
    vip_lesson.update_job(user_id,job_id,status='GENERATING_IMAGE',image_status='GENERATING',image_prompt=prompt[:8000],image_error='')
    last=i18n.tr('bot.lesson_web.img_none')
    for attempt in (1,2):
        try:
            raw=await asyncio.wait_for(asyncio.to_thread(image_service.generate_image,prompt),timeout=config.VIP_LESSON_IMAGE_TIMEOUT_SEC)
            mime,ext=vip_lesson.check_image(raw)
            path=await asyncio.to_thread(vip_lesson.save_image,user_id,job_id,raw,ext)
            vip_lesson.update_job(user_id,job_id,status='DONE',image_status='READY',image_path=path,image_mime=mime,image_error='')
            config.logger.info('[VipLesson][Image] user=%s job=%s ready %s %d bytes (attempt %d)',user_id,job_id,mime,len(raw),attempt)
            return True,''
        except asyncio.TimeoutError:
            last=i18n.tr('bot.lesson_web.img_timeout', sec=config.VIP_LESSON_IMAGE_TIMEOUT_SEC)
            config.logger.warning('[VipLesson][Image] timeout user=%s job=%s',user_id,job_id)
            break
        except ValueError as exc:
            last=str(exc)
            config.logger.warning('[VipLesson][Image] invalid image user=%s job=%s attempt=%d: %s',user_id,job_id,attempt,exc)
        except Exception as exc:
            text=vip_lesson.clean_text(exc,240)
            config.logger.warning('[VipLesson][Image] failed user=%s job=%s attempt=%d: %s',user_id,job_id,attempt,text)
            if 'CLOUDFLARE_API_TOKEN' in str(exc):
                last=i18n.tr('bot.lesson_web.img_not_configured')
                break
            last=i18n.tr('bot.lesson_web.img_service', e=text)
            if re.search(r'HTTP (400|401|403)',str(exc)):
                break
        await asyncio.sleep(1.5)
    vip_lesson.update_job(user_id,job_id,status='DONE',image_status='FAILED',image_error=vip_lesson.clean_text(last,300))
    return False,last


async def vip_lesson_submit(request):
    try:
        user_id=_vip_user(request)
        body=await request.json()
        if not isinstance(body,dict): body={}
        job_id=str(body.get('job_id') or '').strip()
        data=body.get('lesson')
        model=str(body.get('model') or '')[:80]
        if not job_id or not isinstance(data,dict):
            return web.json_response({'ok':False,'error_code':'bad_request','message':i18n.tr('bot.lesson_web.bad_job_data')},status=400)
        async with _vip_job_lock(job_id):
            return await _vip_lesson_submit_locked(user_id,job_id,data,model)
    except _VipRequired:
        return _vip_denied(i18n.tr('bot.lesson_web.vip_inactive'))
    except web.HTTPException as exc:
        return _json_http_error(exc.status,exc.text or i18n.tr('bot.lesson_web.auth_fail'))
    except Exception as exc:
        config.logger.exception('[VipLesson] submit error: %s',exc)
        return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.submit_fail')},status=500)


async def _vip_lesson_submit_locked(user_id,job_id,data,model):
    row=vip_lesson.get_job(user_id,job_id)
    if not row:
        return web.json_response({'ok':False,'error_code':'job_not_found','message':i18n.tr('bot.lesson_web.job_gone')},status=404)
    if not vip_lesson.has_lesson(row):
        if row['status'] not in vip_lesson.SUBMITTABLE:
            return web.json_response({'ok':False,'error_code':'bad_state','message':i18n.tr('bot.lesson_web.job_state', status=row["status"])},status=409)
        if int(row.get('attempts') or 0)>=vip_lesson.MAX_SUBMIT_ATTEMPTS:
            return web.json_response({'ok':False,'error_code':'job_exhausted','retryable':False,'message':i18n.tr('bot.lesson_web.job_exhausted')},status=409)
        spec=json.loads(row['context_json'])
        attempts=int(row.get('attempts') or 0)+1
        vip_lesson.update_job(user_id,job_id,status='VALIDATING',attempts=attempts,model=model)
        ok,reason,lesson=await asyncio.to_thread(lesson_factory.validate,data,spec,vip_lesson.lesson_id(job_id))
        if ok and await asyncio.to_thread(vip_lesson.duplicate_of_previous,lesson,vip_lesson.recent_lessons(user_id,30)):
            ok,reason=False,'duplicate'
        if not ok:
            left=max(0,vip_lesson.MAX_SUBMIT_ATTEMPTS-attempts)
            vip_lesson.update_job(user_id,job_id,status='FAILED',failed_step='validate',error=vip_lesson.clean_text(reason))
            config.logger.warning('[VipLesson][Validate] rejected user=%s job=%s level=%s reason=%s attempt=%d',user_id,job_id,spec['level'],reason,attempts)
            return web.json_response({'ok':False,'error_code':'validation_failed','reason':reason,'retryable':left>0,'attempts_left':left,
                                      'message':lesson_factory.reason_text(reason)},status=422)
        vip_lesson.update_job(user_id,job_id,status='DONE',lesson_json=json.dumps(lesson,ensure_ascii=False,separators=(',',':')),
                              title=lesson['title']['es'][:200],model=model,error='',failed_step='',image_status='NONE')
        config.logger.info('[VipLesson][Saved] user=%s job=%s level=%s',user_id,job_id,spec['level'])
        row=vip_lesson.get_job(user_id,job_id)
    return web.json_response({**_vip_result_payload(row),'message':i18n.tr('bot.lesson_web.saved_ok')})


async def vip_lesson_image_create(request):
    try:
        user_id=_vip_user(request)
        try: body=await request.json()
        except Exception: body={}
        job_id=str(body.get('job_id') or '').strip()
        row=vip_lesson.get_job(user_id,job_id) if job_id else None
        if not row:
            return web.json_response({'ok':False,'error_code':'job_not_found','message':i18n.tr('bot.lesson_web.not_on_server')},status=404)
        if not vip_lesson.has_lesson(row):
            return web.json_response({'ok':False,'error_code':'no_lesson','message':i18n.tr('bot.lesson_web.no_lesson_img')},status=409)
        async with _vip_job_lock(job_id):
            row=vip_lesson.get_job(user_id,job_id)
            if not row:
                return web.json_response({'ok':False,'error_code':'job_not_found','message':i18n.tr('bot.lesson_web.not_on_server')},status=404)
            if row.get('image_status')=='READY' and vip_lesson.image_file(row) and not body.get('force'):
                return web.json_response(_vip_result_payload(row,include_lesson=False))
            lesson=json.loads(row['lesson_json'])
            ok,error=await _vip_generate_image(user_id,job_id,vip_lesson.image_prompt(lesson))
            row=vip_lesson.get_job(user_id,job_id)
            out=_vip_result_payload(row,include_lesson=False)
            if not ok:
                out.update({'ok':False,'error_code':'image_failed','retryable':True,'message':error})
                return web.json_response(out,status=502)
            return web.json_response(out)
    except _VipRequired:
        return _vip_denied(i18n.tr('bot.lesson_web.vip_inactive'))
    except web.HTTPException as exc:
        return _json_http_error(exc.status,exc.text or i18n.tr('bot.lesson_web.auth_fail'))
    except Exception as exc:
        config.logger.exception('[VipLesson] image error: %s',exc)
        return web.json_response({'ok':False,'error_code':'image_failed','retryable':True,'message':i18n.tr('bot.lesson_web.img_now')},status=500)


async def vip_lesson_image_get(request):
    try:
        user_id=_vip_user(request)
        row=vip_lesson.get_job(user_id,str(request.query.get('job_id') or '').strip())
        path=vip_lesson.image_file(row) if row else None
        if not path:
            return _json_http_error(404,i18n.tr('bot.lesson_web.no_image'))
        return web.FileResponse(path,headers={'Content-Type':row.get('image_mime') or 'image/png','Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff'})
    except _VipRequired:
        return _vip_denied(i18n.tr('bot.lesson_web.vip_inactive'))
    except web.HTTPException as exc:
        return _json_http_error(exc.status,exc.text or i18n.tr('bot.lesson_web.auth_fail'))
    except Exception as exc:
        config.logger.exception('[VipLesson] image get error: %s',exc)
        return _json_http_error(500,i18n.tr('bot.lesson_web.img_load'))


async def vip_lesson_result(request):
    try:
        user_id=_vip_user(request)
        row=vip_lesson.get_job(user_id,str(request.query.get('job_id') or '').strip())
        if not row:
            return web.json_response({'ok':False,'error_code':'job_not_found','message':i18n.tr('bot.lesson_web.not_on_server')},status=404)
        if not vip_lesson.has_lesson(row):
            return web.json_response({'ok':False,'error_code':'no_lesson','job':vip_lesson.public_job(row),'message':i18n.tr('bot.lesson_web.not_finished')},status=409)
        return web.json_response(_vip_result_payload(row))
    except _VipRequired:
        return _vip_denied(i18n.tr('bot.lesson_web.vip_inactive'))
    except web.HTTPException as exc:
        return _json_http_error(exc.status,exc.text or i18n.tr('bot.lesson_web.auth_fail'))
    except Exception as exc:
        config.logger.exception('[VipLesson] result error: %s',exc)
        return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.read_fail')},status=500)


async def vip_lesson_jobs(request):
    try:
        user_id=_vip_user(request)
        try: vip_lesson.cleanup()
        except Exception as exc: config.logger.warning('[VipLesson] cleanup skipped: %s',exc)
        return web.json_response({'ok':True,'jobs':vip_lesson.list_jobs(user_id),'limits':_vip_lesson_limits()})
    except _VipRequired:
        return _vip_denied(i18n.tr('bot.lesson_web.vip_inactive'))
    except web.HTTPException as exc:
        return _json_http_error(exc.status,exc.text or i18n.tr('bot.lesson_web.auth_fail'))
    except Exception as exc:
        config.logger.exception('[VipLesson] jobs error: %s',exc)
        return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.list_fail')},status=500)


async def _refresh_voice_catalog():
    try:
        await asyncio.to_thread(voice_catalog.refresh)
    except Exception as exc:
        config.logger.warning('[VoiceCatalog] refresh skipped: %s',exc)


async def vip_lesson_config(request):
    try:
        _vip_user(request)
        await _refresh_voice_catalog()
        return web.json_response({'ok':True,'models':_lesson_models('text'),'tts_models':_lesson_models('tts'),
                                  'tts_voices':list(config.GEMINI_TTS_VOICES),'tts_voice_catalog':voice_catalog.public_catalog(),'image_model':config.CLOUDFLARE_IMAGE_MODEL,'limits':_vip_lesson_limits()})
    except _VipRequired:
        return _vip_denied(i18n.tr('bot.lesson_web.vip_inactive'))
    except web.HTTPException as exc:
        return _json_http_error(exc.status,exc.text or i18n.tr('bot.lesson_web.auth_fail'))


async def vip_lesson_delete(request):
    try:
        user_id=_vip_user(request,need_vip=False)
        try: body=await request.json()
        except Exception: body={}
        job_id=str(body.get('job_id') or '').strip()
        if not job_id:
            return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.missing_job')},status=400)
        deleted=vip_lesson.delete_job(user_id,job_id)
        return web.json_response({'ok':True,'deleted':bool(deleted)})
    except web.HTTPException as exc:
        return _json_http_error(exc.status,exc.text or i18n.tr('bot.lesson_web.auth_fail'))
    except Exception as exc:
        config.logger.exception('[VipLesson] delete error: %s',exc)
        return web.json_response({'ok':False,'message':i18n.tr('bot.lesson_web.delete_fail')},status=500)




def add_routes(app):
    app.router.add_get('/webapp/api-key', api_key_page)
    app.router.add_get('/webapp/interprete', interpreter_page)
    app.router.add_get('/webapp/live-interpreter.js', live_interpreter_script)
    app.router.add_post('/api/vip/translator/start', translator_start_api)
    app.router.add_post('/api/vip/translator/end', translator_end_api)
    app.router.add_get('/api/vip/translator/history', translator_history_api)
    app.router.add_post('/api/vip/translator/history', translator_history_api)
    app.router.add_get('/webapp/grammar', lambda request: web.FileResponse(WEBAPP_ROOT/'grammar.html',headers={'Cache-Control':'no-store, no-cache, must-revalidate, max-age=0'}))
    app.router.add_post('/api/vip/teacher/tool', vip_teacher_tool)
    app.router.add_post('/api/vip/teacher/live/setup', vip_teacher_live_setup)
    app.router.add_post('/api/vip/teacher/live/end', vip_teacher_live_end)
    app.router.add_post('/api/vip/teacher/session/analysis', vip_teacher_session_analysis)
    app.router.add_get('/webapp/live-teacher.js', live_teacher_script)
    app.router.add_post('/api/vip/lesson/context', vip_lesson_context)
    app.router.add_post('/api/vip/lesson/submit', vip_lesson_submit)
    app.router.add_post('/api/vip/lesson/localize', vip_lesson_localize)
    app.router.add_get('/api/vip/lesson/status', vip_lesson_status)
    app.router.add_get('/webapp/vip-lesson-core.js', vip_lesson_core_script)
    app.router.add_get('/webapp/lesson-view.js', lambda request: web.FileResponse(WEBAPP_ROOT/'lesson_view.js',headers={'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store, no-cache, must-revalidate, max-age=0'}))
    app.router.add_get('/webapp/lesson-view.css', lambda request: web.FileResponse(WEBAPP_ROOT/'lesson_view.css',headers={'Content-Type':'text/css; charset=utf-8','Cache-Control':'no-store, no-cache, must-revalidate, max-age=0'}))
    app.router.add_post('/api/vip/lesson/stage', vip_lesson_stage)
    app.router.add_post('/api/vip/lesson/image', vip_lesson_image_create)
    app.router.add_get('/api/vip/lesson/image', vip_lesson_image_get)
    app.router.add_get('/api/vip/lesson/result', vip_lesson_result)
    app.router.add_get('/api/vip/lesson/jobs', vip_lesson_jobs)
    app.router.add_get('/api/vip/lesson/config', vip_lesson_config)
    app.router.add_post('/api/vip/lesson/delete', vip_lesson_delete)
    from system import vocab6000_web
    vocab6000_web.add_routes(app)
    from system import learning_hub_web
    learning_hub_web.add_routes(app)
    from system import practice_web
    practice_web.add_routes(app)
    from system import community_web
    community_web.add_routes(app)
    from system import career_english_web
    career_english_web.add_routes(app)
