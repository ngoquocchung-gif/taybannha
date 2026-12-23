(function (root) {
  'use strict';

  var GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';

  function redact(value) {
    return String(value == null ? '' : value)
      .replace(/AIza[0-9A-Za-z_\-]{8,}/g, '[API key]')
      .replace(/(key|token|bearer)([=:\s]+)[0-9A-Za-z_\-.]{16,}/gi, '$1$2[hidden]');
  }
  function sleepMs(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function uid() {
    var s = '';
    for (var i = 0; i < 4; i++) s += Math.floor((1 + Math.random()) * 0x10000000).toString(36);
    return s.slice(0, 24) + Date.now().toString(36);
  }

  function LessonError(kind, message, extra) {
    var e = new Error(redact(message));
    e.name = 'LessonError';
    e.kind = kind;
    if (extra) for (var k in extra) e[k] = extra[k];
    return e;
  }

  var BUSY_MS = 10 * 60 * 1000, SLOW_FAIL_MS = 20000;
  var ZERO_LIMIT = /limit:\s*0(?!\d)|(?:no|not available (?:on|in|for)|not (?:included|supported) (?:in|on|for)) (?:the )?free[ _-]?tier|free[ _-]?tier (?:is )?(?:not (?:available|supported|included)|unavailable)/i;
  var NEEDS_BILLING = /only (?:accessible|available) (?:to|for) (?:billed|paid)|(?:requires?|needs?) (?:a )?(?:paid|billing)|billing (?:account )?(?:is )?(?:required|must be)|enable billing|paid (?:plan|tier|account)s? (?:only|required)/i;
  function isNoFree(status, message) {
    var m = String(message || '');
    if (status === 429 || !status) return ZERO_LIMIT.test(m);
    if (status === 400 || status === 403) return ZERO_LIMIT.test(m) || NEEDS_BILLING.test(m);
    return false;
  }

  function classifyHttp(status, message, apiStatus) {
    var m = String(message || '').toLowerCase(), s = String(apiStatus || '').toUpperCase();
    if (isNoFree(status, message)) return 'no_free_tier';
    if (/user location is not supported|not available in your country|unsupported country/.test(m) && (status === 400 || status === 403)) return 'region_blocked';
    if (status === 400) {
      if (/api key not valid|api_key_invalid|api key expired|invalid api key/.test(m) || s === 'API_KEY_INVALID') return 'key_invalid';
      if (/is not found for api version|not supported for generatecontent|unknown model|model.*not found/.test(m)) return 'model_not_found';
      if (/response_?mime_?type|json mode|responsemimetype/.test(m)) return 'json_mode_unsupported';
      return 'bad_request';
    }
    if (status === 401) return 'key_invalid';
    if (status === 403) {
      if (/leaked|suspended|api key not valid|api_key_invalid|api key expired|key.*(revoked|deleted|blocked)/.test(m)) return 'key_invalid';
      return 'forbidden';
    }
    if (status === 404) return 'model_not_found';
    if (status === 429) return 'quota';
    if (status === 500) return 'server';
    if (status === 503) return 'overloaded';
    if (status === 504 || status === 408) return 'timeout';
    if (status >= 500) return 'server';
    return 'bad_request';
  }

  function Lx(k, v) { return root.AppI18n.t(k, v); }
  function btnName(k) { return Lx(k).replace(/^[^\p{L}]+/u, ''); }
  var KIND_VI = {};
  ['no_key', 'key_invalid', 'all_keys_invalid', 'quota', 'no_free_tier', 'model_not_found', 'no_model', 'bad_request', 'region_blocked', 'forbidden', 'server', 'overloaded', 'timeout', 'network', 'max_tokens', 'bad_json', 'empty', 'blocked', 'budget', 'bad_audio'].forEach(function (k) {
    Object.defineProperty(KIND_VI, k, { enumerable: true, get: function () { return Lx('vc.kind.' + k); } });
  });
  function explain(err) {
    if (!err) return Lx('vc.unknown');
    if (KIND_VI[err.kind]) return KIND_VI[err.kind];
    if (err.name === 'LessonError') return redact(err.message);
    return Lx('vc.unknown');
  }

  function sliceOuterObject(s) {
    var start = s.indexOf('{');
    if (start < 0) return s;
    var depth = 0, inStr = false, esc = false;
    for (var i = start; i < s.length; i++) {
      var ch = s[i];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) return s.slice(start, i + 1); }
    }
    return s.slice(start);
  }
  function escapeControlCharsInStrings(s) {
    var out = '', inStr = false, esc = false;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i], code = s.charCodeAt(i);
      if (inStr) {
        if (esc) { esc = false; out += ch; continue; }
        if (ch === '\\') { esc = true; out += ch; continue; }
        if (ch === '"') { inStr = false; out += ch; continue; }
        if (code < 0x20) { out += ch === '\n' ? '\\n' : ch === '\r' ? '\\r' : ch === '\t' ? '\\t' : ' '; continue; }
        out += ch;
      } else { if (ch === '"') inStr = true; out += ch; }
    }
    return out;
  }
  function parseLessonJson(raw) {
    var s = String(raw == null ? '' : raw).replace(/^﻿/, '').trim();
    if (!s) throw LessonError('empty', Lx('vc.kind.empty'));
    var attempts = [];
    attempts.push(s);
    var fenced = s.replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();
    var m = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (m) fenced = m[1].trim();
    attempts.push(fenced);
    var outer = sliceOuterObject(fenced);
    attempts.push(outer);
    var cleaned = escapeControlCharsInStrings(outer).replace(/,\s*([}\]])/g, '$1');
    attempts.push(cleaned);
    for (var i = 0; i < attempts.length; i++) {
      try {
        var v = JSON.parse(attempts[i]);
        if (Array.isArray(v) && v.length === 1 && v[0] && typeof v[0] === 'object') v = v[0];
        if (v && typeof v === 'object' && !Array.isArray(v)) return v;
      } catch (e) {  }
    }
    throw LessonError('bad_json', Lx('vc.kind.bad_json'));
  }

  function fetchWithTimeout(fetchFn, url, options, ms) {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (controller) controller.abort(); }, ms);
    var opts = Object.assign({}, options, controller ? { signal: controller.signal } : {});
    return Promise.resolve().then(function () { return fetchFn(url, opts); }).then(
      function (r) { clearTimeout(timer); return r; },
      function (e) {
        clearTimeout(timer);
        if (e && (e.name === 'AbortError' || /abort/i.test(String(e.message || '')))) throw LessonError('timeout', Lx('vc.kind.timeout') + ' (' + Lx('vc.seconds', { n: Math.round(ms / 1000) }) + ')');
        throw LessonError('network', Lx('vc.kind.network') + ' (' + (e && e.message || 'network error') + ')');
      });
  }

  function httpError(r, d, model) {
    var err = (d && d.error) || {};
    var kind = classifyHttp(r.status, err.message, err.status);
    var retry = 0;
    (err.details || []).forEach(function (x) { var t = x && x.retryDelay && parseFloat(x.retryDelay); if (t > 0) retry = t; });
    return LessonError(kind, 'Gemini HTTP ' + r.status + ': ' + String(err.message || 'request failed').slice(0, 240), { httpStatus: r.status, model: model, retryAfter: retry });
  }

  function appModels() { try { return (typeof window !== 'undefined' && window.AppWebView && window.AppWebView.models) || null; } catch (e) { return null; } }
  function transcribeModel() { var m = appModels(); var x = m && m.first ? m.first('transcribe', 'newest') : null; return x || TRANSCRIBE_MODEL; }
  function reportModel(model, ok, status, message) {
    var m = appModels();
    if (!m || !m.report || !model || !(ok || status === 400 || status === 403 || status === 404)) return;
    try { m.report(model, !!ok, status || 0, '', String(message || '').slice(0, 200)); } catch (e) {}
  }
  function reportFixed(model, status, message) {
    var m = appModels();
    if (!m || !m.report || !model) return;
    var cat = /tts/i.test(model) ? 'tts' : /transcribe/i.test(model) ? 'transcribe' : 'text';
    try { m.report(model, false, status, cat, message + ' model=' + model); } catch (e) {}
  }
  function reportNoFree(model) { reportFixed(model, 429, 'HTTP 429 free tier unavailable (limit: 0)'); }
  function reportBusy(model) { reportFixed(model, 503, 'HTTP 503 model busy'); }

  function countUsage(model, body, ok) {
    try {
      var u = root.AppWebView && root.AppWebView.usage; if (!u || !u.count) return;
      var gc = (body && body.generationConfig) || {};
      var parts = JSON.stringify((body && body.contents) || []);
      var hasAudio = parts.indexOf('inline_data') >= 0 || parts.indexOf('inlineData') >= 0;
      u.count(gc.responseModalities ? 'lesson_tts' : (hasAudio ? 'transcribe' : 'lesson_text'), model, !!ok);
    } catch (e) {}
  }
  function clampTokens(model, n) {
    var m = appModels(), info = null;
    try { info = m && m.info ? m.info(model) : null; } catch (e) { info = null; }
    var lim = info && info.output_limit;
    return lim && n > lim ? lim : n;
  }

  function createGemini(options) {
    var fetchFn = options.fetch, sleep = options.sleep || sleepMs, log = options.log || function () {};
    var limits = Object.assign({ max_output_tokens: 32768, text_timeout_ms: 240000, tts_timeout_ms: 120000, max_gemini_calls: 6 }, options.limits || {});
    var state = options.state || {};
    state.badKeys = state.badKeys || {}; state.deadModels = state.deadModels || {}; state.quota = state.quota || {};
    state.noJsonMode = state.noJsonMode || {}; state.ttsShape = state.ttsShape || {}; state.denied = state.denied || {}; state.busy = state.busy || {}; state.rr = state.rr || 0;
    var now = options.now || Date.now;

    function keys() {
      var seen = {}, out = [];
      (options.getKeys() || []).forEach(function (k) { k = String(k || '').trim(); if (k && !seen[k]) { seen[k] = 1; out.push(k); } });
      return out;
    }
    function usableKeys() { return keys().filter(function (k) { return !state.badKeys[k]; }); }
    function alive(models) { return (models || []).map(function (m) { return String(m || '').trim(); }).filter(function (m, i, a) { return m && a.indexOf(m) === i && !(state.deadModels[m] > now()); }); }
    function quotaBlocked(key, model) { return (state.quota[key + '|' + model] || 0) > now(); }
    function isBusy(model) { return (state.busy[model] || 0) > now(); }
    function markBusy(model) { state.busy[model] = now() + BUSY_MS; (options.reportBusy || reportBusy)(model); }
    function markNoFree(model, key, e) {
      state.denied[key + '|' + model] = true;
      var all = usableKeys().every(function (k) { return state.denied[k + '|' + model]; });
      if (all) (options.reportNoFree || reportNoFree)(model);
      return all;
    }
    function rotate(list) { if (!list.length) return list; var n = state.rr++ % list.length; return list.slice(n).concat(list.slice(0, n)); }

    async function post(model, key, body, timeoutMs) {
      var r = await fetchWithTimeout(fetchFn, GEMINI_BASE + encodeURIComponent(model) + ':generateContent',
        { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) }, timeoutMs);
      var d = await r.json().catch(function () { return {}; });
      (options.reportModel || reportModel)(model, r.ok, r.status, !r.ok && d && d.error && d.error.message);
      countUsage(model, body, r.ok);
      if (!r.ok) throw httpError(r, d, model);
      return d;
    }

    async function textCall(prompt, key, model, jsonMode) {
      var gen = { maxOutputTokens: clampTokens(model, limits.max_output_tokens) };
      if (jsonMode) gen.responseMimeType = 'application/json';
      var d = await post(model, key, { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: gen }, limits.text_timeout_ms);
      if (d && d.promptFeedback && d.promptFeedback.blockReason) throw LessonError('blocked', Lx('vc.kind.blocked') + ' (' + d.promptFeedback.blockReason + ')', { model: model });
      var cand = (d && d.candidates && d.candidates[0]) || {};
      var text = ((cand.content && cand.content.parts) || []).filter(function (p) { return p && !p.thought && typeof p.text === 'string'; }).map(function (p) { return p.text; }).join('').trim();
      var finish = String(cand.finishReason || '');
      if (finish === 'MAX_TOKENS') throw LessonError('max_tokens', Lx('vc.kind.max_tokens'), { model: model });
      if (/SAFETY|RECITATION|PROHIBITED|BLOCKLIST|SPII/.test(finish) && !text) throw LessonError('blocked', Lx('vc.kind.blocked') + ' (' + finish + ')', { model: model });
      if (!text) throw LessonError('empty', Lx('vc.kind.empty'), { model: model });
      return text;
    }

    async function rotateCalls(models, budget, attempt, label) {
      var calls = 0, spent = 0, last = null, counts = {};
      var bump = function (k) { counts[k] = (counts[k] || 0) + 1; return counts[k]; };
      if (!keys().length) throw LessonError('no_key', Lx('vc.kind.no_key'));
      var order = alive(models);
      if (!order.length) throw LessonError('no_model', Lx('vc.kind.no_model'));
      order = order.filter(function (m) { return !isBusy(m); }).concat(order.filter(isBusy));
      for (var mi = 0; mi < order.length; mi++) {
        var model = order[mi], retriedServer = false, retriedParse = false;
        var ks = rotate(usableKeys());
        if (!ks.length) throw LessonError('all_keys_invalid', Lx('vc.kind.all_keys_invalid'), { calls: calls });
        var ki = 0;
        while (ki < ks.length) {
          var key = ks[ki];
          if (state.badKeys[key] || quotaBlocked(key, model) || state.denied[key + '|' + model]) { ki++; continue; }
          if (spent >= budget) { if (last) { last.budgetExhausted = true; throw last; } throw LessonError('budget', Lx('vc.kind.budget'), { calls: calls }); }
          calls++; spent++;
          var startedAt = now();
          try {
            var value = await attempt(model, key);
            return { value: value, model: model, keyIndex: keys().indexOf(key), calls: calls };
          } catch (e) {
            last = e; e.calls = calls;
            log(label + ' ' + model + ' key#' + (keys().indexOf(key) + 1) + ': ' + (e.kind || 'error') + (e.httpStatus ? ' ' + e.httpStatus : ''));
            var kind = e.kind || 'unknown';
            if (kind === 'key_invalid' || kind === 'quota' || kind === 'no_free_tier' || kind === 'model_not_found' || kind === 'forbidden') spent--;
            if (kind === 'no_free_tier') { markNoFree(model, key, e); ki++; continue; }
            if (kind === 'key_invalid') { state.badKeys[key] = true; ki++; if (!usableKeys().length) throw LessonError('all_keys_invalid', Lx('vc.kind.all_keys_invalid'), { httpStatus: e.httpStatus, calls: calls }); continue; }
            if (kind === 'quota') { state.quota[key + '|' + model] = now() + Math.min(600, Math.max(30, e.retryAfter || 60)) * 1000; ki++; continue; }
            if (kind === 'model_not_found') { state.deadModels[model] = now() + 6 * 3600 * 1000; break; }
            if (kind === 'json_mode_unsupported' && !state.noJsonMode[model]) { state.noJsonMode[model] = true; continue; }
            if (kind === 'region_blocked' || kind === 'blocked' && bump('blocked') >= 2) throw e;
            if (kind === 'forbidden') { state.denied[key + '|' + model] = true; ki++; continue; }
            if (kind === 'bad_request') { if (bump('bad') >= 2) throw e; break; }
            if (kind === 'server' || kind === 'overloaded') {
              if (!retriedServer && bump('server') <= 2 && now() - startedAt < SLOW_FAIL_MS) { retriedServer = true; await sleep(1500); continue; }
              markBusy(model);
              break;
            }
            if (kind === 'timeout') { markBusy(model); if (bump('timeout') >= 2) throw e; break; }
            if (kind === 'network') { if (bump('network') >= 2) throw e; await sleep(1000); continue; }
            if (kind === 'max_tokens') { if (bump('max_tokens') >= 2) throw e; break; }
            if (kind === 'bad_json' || kind === 'empty' || kind === 'bad_audio') { if (!retriedParse) { retriedParse = true; continue; } break; }
            if (kind === 'blocked') break;
            if (bump('unknown') >= 2) throw e;
            break;
          }
        }
      }
      if (last) throw last;
      throw LessonError('quota', Lx('vc.kind.quota'), { calls: calls });
    }

    async function generateJson(prompt, opts) {
      opts = opts || {};
      var budget = opts.maxCalls || limits.max_gemini_calls;
      var attempt = async function (model, key) {
        var jsonMode = !state.noJsonMode[model];
        var raw = await textCall(prompt + '\n\nReturn exactly one valid JSON object and nothing else. No Markdown fences.', key, model, jsonMode);
        return parseLessonJson(raw);
      };
      var r = await rotateCalls(opts.models || options.models, budget, attempt, opts.label || 'text');
      return { data: r.value, model: r.model, keyIndex: r.keyIndex, calls: r.calls };
    }

    var SHAPES = ['voice', 'prebuilt_lang', 'prebuilt'];
    function defaultShape(model) { return /gemini-(2\.\d|3\.[0-7])-/.test(model) ? 'prebuilt_lang' : 'voice'; }
    function ttsBody(text, voice, languageCode, shape) {
      var speech = shape === 'voice' ? { voiceConfig: { voice: voice } } : { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } };
      if (shape === 'prebuilt_lang' && languageCode) speech.languageCode = languageCode;
      return { contents: [{ role: 'user', parts: [{ text: text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: speech } };
    }
    async function ttsCall(text, key, model, voice, languageCode) {
      var tried = {}, shape = state.ttsShape[model] || defaultShape(model), lastErr = null;
      for (var n = 0; n < SHAPES.length; n++) {
        tried[shape] = true;
        try {
          var d = await post(model, key, ttsBody(text, voice, languageCode, shape), limits.tts_timeout_ms);
          state.ttsShape[model] = shape;
          var part = extractAudio(d);
          if (!part) throw LessonError('bad_audio', Lx('vc.kind.bad_audio'), { model: model });
          return decodeAudio(part.data, part.mime);
        } catch (e) {
          lastErr = e;
          if (e.kind !== 'bad_request') throw e;
          shape = SHAPES.filter(function (s) { return !tried[s]; })[0];
          if (!shape) break;
        }
      }
      throw lastErr;
    }

    async function synthesize(text, opts) {
      opts = opts || {};
      text = String(text || '').trim();
      if (!text) throw LessonError('bad_audio', Lx('vc.kind.bad_audio'));
      var voices = (options.ttsVoices || []).filter(Boolean);
      var voice = opts.voice || voices[Math.floor(Math.random() * voices.length)] || 'Kore';
      var chunks = splitForTts(text, opts.maxChars || 2800);
      var models = options.ttsModels || [], parts = [], used = null, calls = 0;
      for (var i = 0; i < chunks.length; i++) {
        var r = await rotateCalls(used ? [used].concat(models.filter(function (m) { return m !== used; })) : models, opts.maxCalls || 4, function (model, key) {
          return ttsCall(chunks[i], key, model, voice, opts.languageCode);
        }, 'tts');
        used = r.model; calls += r.calls; parts.push(r.value);
      }
      var audio = joinAudio(parts);
      audio.model = used; audio.voice = voice; audio.calls = calls; audio.chunks = chunks.length;
      return audio;
    }

    function ttsLessonBody(plan) {
      var multi = plan.mode === 'multi';
      var parts = plan.turns.map(function (t) {
        var meta = {};
        if (multi) meta.speaker = t.speaker;
        if (gs(t.style)) meta.style = gs(t.style);
        var part = { text: t.text };
        if (Object.keys(meta).length) part.speech_metadata = meta;
        return part;
      });
      var speech = multi
        ? { multiSpeakerVoiceConfig: { speakerVoiceConfigs: plan.speakers.map(function (x) { return { speaker: x.speaker, voiceConfig: { prebuiltVoiceConfig: { voiceName: x.voice } } }; }) } }
        : { voiceConfig: { voice: plan.voice } };
      return { contents: [{ role: 'user', parts: parts }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: speech } };
    }

    async function synthesizeOnce(plan, opts) {
      if (!plan || plan.mode !== 'multi' || checkPlan(plan)) return sendTts(plan, opts);
      var sent = 0, clips = [], rate = 0, channels = 0, last = null, s;
      var send = async function (p) {
        try { var r = await sendTts(p, opts); sent++; return r; }
        catch (e) { if (e.ttsInfo) e.ttsInfo.httpRequestCount += sent; throw e; }
      };
      for (s = 0; s < plan.speakers.length; s++) {
        var who = plan.speakers[s], at = [];
        plan.turns.forEach(function (t, i) { if (t.speaker === who.speaker) at.push(i); });
        var r = await send(voiceSubPlan(plan, who, at));
        var cut = r.pcm && (!rate || (r.rate === rate && r.channels === channels))
          ? splitByPause(r.pcm, r.rate, r.channels, at.map(function (i) { return plan.turns[i].text; })) : null;
        if (!cut) break;
        rate = r.rate; channels = r.channels; last = r;
        at.forEach(function (i, k) { clips[i] = cut[k]; });
      }
      if (s < plan.speakers.length) {
        var whole = await send(plan);
        whole.httpRequestCount = whole.info.httpRequestCount = sent;
        whole.voiceSplit = 'fallback';
        return whole;
      }
      var wav = joinClips(clips, rate, channels);
      Object.assign(last.info, { httpRequestCount: sent, voice: voiceLabel(plan), mode: plan.mode, speakers: plan.speakers.length });
      return { bytes: wav, mime: 'audio/wav', seconds: (wav.length - 44) / (rate * channels * 2), sourceMime: last.sourceMime, model: last.model,
        voice: last.info.voice, info: last.info, httpRequestCount: sent, voiceSplit: 'ok' };
    }

    async function sendTts(plan, opts) {
      opts = opts || {};
      var info = { httpRequestCount: 0, model: '', voice: '', mode: '', status: 'not_sent' };
      var stop = function (kind, msg) { return LessonError(kind, msg, { ttsInfo: info, ttsStatus: 'failed' }); };
      var bad = checkPlan(plan);
      if (bad) throw stop('bad_plan', bad);
      if (!keys().length) throw stop('no_key', Lx('vc.kind.no_key'));
      var ks = usableKeys();
      if (!ks.length) throw stop('all_keys_invalid', Lx('vc.kind.all_keys_invalid'));
      var order = alive(options.ttsModels || []).filter(isSpeechMetadataModel);
      if (!order.length) throw stop('no_speech_model', Lx('vc.no_speech_model'));
      var model = '', key = '', d, timeout = opts.timeoutMs || limits.single_tts_timeout_ms || Math.max(limits.tts_timeout_ms || 0, 240000);
      info.freeTierSkipped = [];
      for (;;) {
        model = ''; key = '';
        for (var mi = 0; mi < order.length && !model; mi++) {
          for (var ki = 0; ki < ks.length; ki++) {
            if (!quotaBlocked(ks[ki], order[mi]) && !state.denied[ks[ki] + '|' + order[mi]]) { model = order[mi]; key = ks[ki]; break; }
          }
        }
        if (!model) throw stop(info.freeTierSkipped.length ? 'no_free_tier' : 'quota', Lx(info.freeTierSkipped.length ? 'vc.kind.no_free_tier' : 'vc.kind.quota'));
        info.model = model; info.voice = voiceLabel(plan); info.mode = plan.mode; info.speakers = plan.speakers.length;
        info.httpRequestCount = 1; info.status = 'sent'; info.sentAt = now();
        if (opts.jobId) { state.ttsHttpCount = state.ttsHttpCount || {}; state.ttsHttpCount[opts.jobId] = (state.ttsHttpCount[opts.jobId] || 0) + 1; }
        if (typeof opts.onHttpRequest === 'function') { try { opts.onHttpRequest(info); } catch (x) {} }
        try {
          d = await post(model, key, ttsLessonBody(plan), timeout);
          break;
        } catch (e) {
          if (e.kind === 'no_free_tier') {
            markNoFree(model, key, e);
            info.freeTierSkipped.push(model);
            info.status = 'not_sent'; info.httpRequestCount = 0;
            if (opts.jobId && state.ttsHttpCount) state.ttsHttpCount[opts.jobId] = Math.max(0, (state.ttsHttpCount[opts.jobId] || 1) - 1);
            continue;
          }
          info.status = (e.kind === 'timeout' || e.kind === 'network') ? 'unknown' : 'failed';
          if (e.kind === 'key_invalid') state.badKeys[key] = true;
          if (e.kind === 'quota') state.quota[key + '|' + model] = now() + Math.min(600, Math.max(30, e.retryAfter || 60)) * 1000;
          if (e.kind === 'model_not_found') state.deadModels[model] = now() + 6 * 3600 * 1000;
          e.ttsInfo = info; e.ttsStatus = info.status;
          throw e;
        }
      }
      var cand = (d && d.candidates && d.candidates[0]) || {};
      info.finishReason = String(cand.finishReason || '');
      var part = extractAudio(d);
      if (!part) { info.status = 'failed'; throw LessonError('bad_audio', Lx('vc.kind.bad_audio') + (info.finishReason ? ' (' + info.finishReason + ')' : ''), { model: model, ttsInfo: info, ttsStatus: 'failed' }); }
      var dec;
      try { dec = decodeAudio(part.data, part.mime); } catch (e) { info.status = 'failed'; e.ttsInfo = info; e.ttsStatus = 'failed'; throw e; }
      info.status = 'ok';
      if (dec.pcm) {
        var wav = pcmToWav([dec.pcm], dec.rate, dec.channels);
        return { bytes: wav, mime: 'audio/wav', seconds: dec.pcm.length / (dec.rate * dec.channels * 2), sourceMime: part.mime, model: model, voice: info.voice, info: info, httpRequestCount: 1,
          pcm: dec.pcm, rate: dec.rate, channels: dec.channels };
      }
      return { bytes: dec.opaque, mime: dec.mime, seconds: 0, sourceMime: part.mime, model: model, voice: info.voice, info: info, httpRequestCount: 1 };
    }

    return { generateJson: generateJson, synthesize: synthesize, synthesizeOnce: synthesizeOnce, ttsLessonBody: ttsLessonBody, fetch: fetchFn, state: state, limits: limits, usableKeys: usableKeys, keys: keys, voiceCatalog: options.ttsVoiceCatalog || null };
  }

  function splitForTts(text, maxChars) {
    var lines = String(text).split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean), out = [], cur = '';
    lines.forEach(function (line) {
      while (line.length > maxChars) {
        var cut = line.lastIndexOf('. ', maxChars); if (cut < maxChars * 0.4) cut = maxChars;
        var head = line.slice(0, cut + 1).trim(); line = line.slice(cut + 1).trim();
        if (cur) { out.push(cur); cur = ''; }
        out.push(head);
      }
      if (cur && (cur.length + line.length + 2) > maxChars) { out.push(cur); cur = ''; }
      cur = cur ? cur + '\n\n' + line : line;
    });
    if (cur) out.push(cur);
    return out;
  }
  function extractAudio(d) {
    var parts = (d && d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [];
    for (var i = 0; i < parts.length; i++) {
      var x = parts[i] && (parts[i].inlineData || parts[i].inline_data);
      if (x && x.data) return { data: x.data, mime: x.mimeType || x.mime_type || '' };
    }
    return null;
  }
  function b64ToBytes(b64) {
    var bin = atob(String(b64).replace(/\s+/g, '')), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function ascii(bytes, o, n) { var s = ''; for (var i = 0; i < n; i++) s += String.fromCharCode(bytes[o + i]); return s; }
  function decodeAudio(b64, mime) {
    var bytes;
    try { bytes = b64ToBytes(b64); } catch (e) { throw LessonError('bad_audio', Lx('vc.kind.bad_audio')); }
    mime = String(mime || '').toLowerCase();
    if (bytes.length > 60 * 1024 * 1024) throw LessonError('bad_audio', Lx('vc.kind.bad_audio'));
    if (bytes.length >= 44 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WAVE') {
      var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), pos = 12, fmt = null, data = null;
      while (pos + 8 <= bytes.length) {
        var id = ascii(bytes, pos, 4), size = view.getUint32(pos + 4, true), body = pos + 8;
        if (id === 'fmt ' && body + 16 <= bytes.length) fmt = { format: view.getUint16(body, true), channels: view.getUint16(body + 2, true), rate: view.getUint32(body + 4, true), bits: view.getUint16(body + 14, true) };
        if (id === 'data') { data = bytes.subarray(body, Math.min(bytes.length, body + size)); break; }
        pos = body + size + (size % 2);
      }
      if (!fmt || !data) throw LessonError('bad_audio', Lx('vc.kind.bad_audio'));
      if (fmt.format !== 1 || fmt.bits !== 16) return checkOpaque(bytes, 'audio/wav');
      return checkPcm(data, fmt.rate, fmt.channels);
    }
    if (/audio\/(l16|pcm|linear16|x-raw)/.test(mime) || !mime) {
      var rm = mime.match(/rate=(\d+)/), cm = mime.match(/channels=(\d+)/);
      return checkPcm(bytes, rm ? parseInt(rm[1], 10) : 24000, cm ? parseInt(cm[1], 10) : 1);
    }
    return checkOpaque(bytes, mime);
  }
  function checkOpaque(bytes, mime) {
    if (bytes.length < 1000) throw LessonError('bad_audio', Lx('vc.kind.bad_audio'));
    return { opaque: bytes, mime: mime || 'audio/wav' };
  }
  function checkPcm(pcm, rate, channels) {
    if (!(rate >= 8000 && rate <= 48000)) rate = 24000;
    if (!(channels >= 1 && channels <= 2)) channels = 1;
    if (pcm.length % 2) pcm = pcm.subarray(0, pcm.length - 1);
    if (pcm.length < rate * channels * 2 * 0.25) throw LessonError('bad_audio', Lx('vc.kind.bad_audio'));
    var step = Math.max(2, Math.floor(pcm.length / 4000) & ~1), loud = false;
    for (var i = 0; i + 1 < pcm.length; i += step) {
      var v = pcm[i] | (pcm[i + 1] << 8); if (v & 0x8000) v -= 0x10000;
      if (v > 64 || v < -64) { loud = true; break; }
    }
    if (!loud) throw LessonError('bad_audio', Lx('vc.kind.bad_audio'));
    return { pcm: pcm, rate: rate, channels: channels };
  }
  function pcmToWav(chunks, rate, channels) {
    var total = chunks.reduce(function (n, c) { return n + c.length; }, 0);
    var buffer = new ArrayBuffer(44 + total), view = new DataView(buffer), out = new Uint8Array(buffer);
    var put = function (o, s) { for (var i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
    put(0, 'RIFF'); view.setUint32(4, 36 + total, true); put(8, 'WAVE'); put(12, 'fmt '); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, channels, true); view.setUint32(24, rate, true);
    view.setUint32(28, rate * channels * 2, true); view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true);
    put(36, 'data'); view.setUint32(40, total, true);
    var off = 44; chunks.forEach(function (c) { out.set(c, off); off += c.length; });
    return out;
  }
  function voiceSubPlan(plan, who, at) {
    return { mode: 'single', speakers: [who], voice: who.voice, turns: at.map(function (i, k) {
      var t = plan.turns[i];
      return { text: k < at.length - 1 ? t.text + ' <long pause>' : t.text, speaker: who.speaker, style: t.style };
    }) };
  }
  function speechWeight(text) { return String(text).length + (String(text).match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length * 2 + 6; }
  function splitByPause(pcm, rate, channels, texts) {
    var frame = 2 * channels, win = Math.round(rate / 50), n = Math.floor(pcm.length / frame / win), count = texts.length;
    if (!n || !count) return null;
    var view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength), peaks = [], w, i;
    for (w = 0; w < n; w++) {
      var top = 0;
      for (i = w * win; i < (w + 1) * win; i += 3) { var v = Math.abs(view.getInt16(i * frame, true)); if (v > top) top = v; }
      peaks.push(top);
    }
    var thr = Math.max(120, peaks.slice().sort(function (a, b) { return a - b; })[Math.floor(n * 0.9)] * 0.06);
    var voiced = [0], first = -1, last = -1, run = -1, gaps = [];
    for (w = 0; w < n; w++) {
      var loud = peaks[w] >= thr;
      voiced.push(voiced[w] + (loud ? 1 : 0));
      if (!loud) { if (run < 0) run = w; continue; }
      if (first < 0) first = w;
      else if (run >= 0 && w - run >= 10) gaps.push([run, w]);
      run = -1; last = w + 1;
    }
    if (first < 0 || gaps.length < count - 1) return null;
    var cuts = [];
    if (count > 1) {
      var weights = texts.map(speechWeight), sum = weights.reduce(function (a, b) { return a + b; }, 0);
      var expect = weights.map(function (x) { return (voiced[last] - voiced[first]) * x / sum; });
      var cost = function (k, a, b) { var r = Math.log((voiced[b] - voiced[a] + 5) / (expect[k] + 5)); return r * r; };
      var bonus = function (g) { return Math.min(g[1] - g[0], 80) / 25; };
      var best = gaps.map(function (g) { return cost(0, first, g[0]) - bonus(g); }), back = [];
      for (var c = 1; c < count - 1; c++) {
        var next = [], from = [];
        for (var j = 0; j < gaps.length; j++) {
          var low = Infinity, pick = -1;
          for (var p = c - 1; p < j; p++) {
            var total = best[p] + cost(c, gaps[p][1], gaps[j][0]);
            if (total < low) { low = total; pick = p; }
          }
          next.push(low - bonus(gaps[j])); from.push(pick);
        }
        best = next; back.push(from);
      }
      var end = -1, min = Infinity;
      for (var e = count - 2; e < gaps.length; e++) {
        var sumCost = best[e] + cost(count - 1, gaps[e][1], last);
        if (sumCost < min) { min = sumCost; end = e; }
      }
      var chosen = [end];
      for (var b = back.length - 1; b >= 0; b--) chosen.unshift(back[b][chosen[0]]);
      cuts = chosen.map(function (x) { return gaps[x]; });
      var starts = [first].concat(cuts.map(function (g) { return g[1]; }));
      var fits = starts.every(function (a, k) {
        var spoken = voiced[k < cuts.length ? cuts[k][0] : last] - voiced[a], ratio = (spoken + 15) / (expect[k] + 15);
        return spoken >= 5 && ratio >= 0.4 && ratio <= 2.5;
      });
      if (!fits || cuts.some(function (g) { return g[1] - g[0] < 35; })) return null;
    }
    return [first].concat(cuts.map(function (g) { return g[1]; })).map(function (a, k) {
      var stop = k < cuts.length ? cuts[k][0] : last;
      return pcm.subarray(Math.max(0, a - 3) * win * frame, Math.min(n, stop + 3) * win * frame);
    });
  }
  function joinClips(clips, rate, channels) {
    var silence = new Uint8Array(Math.round(rate * 0.55) * channels * 2), out = [];
    clips.forEach(function (c, i) { if (i) out.push(silence); out.push(c); });
    return pcmToWav(out, rate, channels);
  }
  function joinAudio(parts) {
    if (!parts.length) throw LessonError('bad_audio', Lx('vc.kind.bad_audio'));
    var pcmParts = parts.filter(function (p) { return p.pcm; });
    if (pcmParts.length === parts.length) {
      var rate = pcmParts[0].rate, ch = pcmParts[0].channels;
      var same = pcmParts.filter(function (p) { return p.rate === rate && p.channels === ch; });
      var bytes = pcmToWav(same.map(function (p) { return p.pcm; }), rate, ch);
      return { bytes: bytes, mime: 'audio/wav', seconds: (bytes.length - 44) / (rate * ch * 2) };
    }
    var first = parts[0];
    if (parts.length > 1) throw LessonError('bad_audio', Lx('vc.kind.bad_audio') + ' (' + (first.mime || '?') + ')');
    return { bytes: first.opaque || pcmToWav([first.pcm], first.rate, first.channels), mime: first.mime || 'audio/wav', seconds: 0 };
  }

  function lessonAudioText(lesson) {
    var lines = [], src = Array.isArray(lesson && lesson.audio_script) && lesson.audio_script.length ? lesson.audio_script : (lesson && lesson.dialogue);
    (src || []).forEach(function (t) { if (t && t.text) lines.push(String(t.text).trim()); });
    if (!lines.length) ((lesson && lesson.situations) || []).forEach(function (s) { ((s && s.dialogue) || []).forEach(function (t) { if (t && t.text) lines.push(String(t.text).trim()); }); });
    return lines.join('\n\n');
  }
  function gs(v) { return v == null ? '' : String(v).replace(/\s+/g, ' ').trim(); }
  function gHash(s) { var h = 2166136261; s = String(s || ''); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul ? Math.imul(h, 16777619) : (h * 16777619) | 0; } return h >>> 0; }
  function gPick(arr, seed, salt) { return arr.length ? arr[gHash(String(seed) + '|' + (salt || '')) % arr.length] : ''; }
  function gQuote(t) { t = gs(t).replace(/^["“”']+|["“”']+$/g, ''); return t ? '“' + t + '”' : ''; }
  function gDot(t) { t = gs(t); return t && !/[.!?…:。！？：।؟]["”')」』]?$/.test(t) ? t + '.' : t; }
  var VI_NARRATION = { voice: 'vi-VN', spoken: { step: 'Bước {n}', challenge: 'Thử thách cuối bài' } };
  var EN_SPOKEN = { step: 'Step {n}', challenge: 'Final challenge' };
  function narration(lesson) {
    var code = gs(lesson && lesson.support_lang) || 'vi', I = root.AppI18n;
    var info = (I && I.info && I.info(code)) || (code === 'vi' ? VI_NARRATION : {});
    var spoken = info.spoken || EN_SPOKEN;
    return { code: code, voice: info.voice || code, step: function (n) { return spoken.step.replace('{n}', n); }, challenge: spoken.challenge };
  }
  function gFacts(lesson) {
    lesson = lesson || {};
    var level = gs(lesson.level || 'A2').toUpperCase();
    var mode = (level === 'C1' || level === 'C2') ? 'immersion' : (level === 'B1' || level === 'B2') ? 'balanced' : 'support';
    var vocab = (Array.isArray(lesson.vocabulary) ? lesson.vocabulary : []).filter(function (v) { return v && gs(v.word); });
    var sits = (Array.isArray(lesson.situations) ? lesson.situations : []).filter(function (s) { return s && typeof s === 'object'; });
    var lines = [];
    sits.forEach(function (s) { (Array.isArray(s.dialogue) ? s.dialogue : []).forEach(function (t) { if (t && gs(t.text)) lines.push({ speaker: gs(t.speaker), text: gs(t.text) }); }); });
    if (!lines.length) (Array.isArray(lesson.dialogue) ? lesson.dialogue : []).forEach(function (t) { if (t && gs(t.text)) lines.push({ speaker: gs(t.speaker), text: gs(t.text) }); });
    var speakers = []; lines.forEach(function (l) { if (l.speaker && speakers.indexOf(l.speaker) < 0) speakers.push(l.speaker); });
    var gp = lesson.grammar_point && typeof lesson.grammar_point === 'object' ? lesson.grammar_point : {};
    var pr = lesson.pronunciation && typeof lesson.pronunciation === 'object' ? lesson.pronunciation : {};
    var sp = lesson.speaking && typeof lesson.speaking === 'object' ? lesson.speaking : {};
    var spp = lesson.speaking_prompt, prompts = [];
    (Array.isArray(sp.prompts) ? sp.prompts : []).forEach(function (p) { p = gs(typeof p === 'object' && p ? (p.question || p.prompt) : p); if (p) prompts.push(p); });
    if (spp && typeof spp === 'object') [spp.prompt_1, spp.prompt_2].forEach(function (p) { p = gs(p); if (p && prompts.indexOf(p) < 0) prompts.push(p); });
    else if (gs(spp) && prompts.indexOf(gs(spp)) < 0) prompts.push(gs(spp));
    var words = vocab.map(function (v) { return gs(v.word); });
    var good = lines.filter(function (l) { return l.text.length >= 12 && l.text.length <= 95; });
    var w0 = (words[0] || '').toLowerCase();
    var keyLine = (good.filter(function (l) { return w0 && l.text.toLowerCase().indexOf(w0) >= 0; })[0] || good[1] || good[0] || lines[0] || {}).text || '';
    var mistakes = vocab.filter(function (v) { return gs(v.common_mistake); });
    return {
      seed: gs(lesson.title) + '|' + gs(lesson.place) + '|' + gs(lesson.situation) + '|' + words.slice(0, 3).join(','),
      title: gs(lesson.title) || 'bài học này', place: gs(lesson.place), situation: gs(lesson.situation), level: level, mode: mode,
      minutes: parseInt(lesson.estimated_time, 10) || 0,
      vocab: vocab, words: words, sits: sits, sit1: sits[0] ? gs(sits[0].title) : '', sitCount: sits.length,
      lines: lines, speakers: speakers, keyLine: keyLine, firstLine: (lines[0] || {}).text || '',
      gTitle: gs(gp.title), gStruct: gs(gp.structure), gMistake: gs(gp.common_mistake), gExample: gs((Array.isArray(gp.examples) ? gp.examples : [])[0]),
      prTarget: gs(pr.target), prTip: gs(pr.mouth_tip), prDrill: gs((Array.isArray(pr.drill_sentences) ? pr.drill_sentences : [])[0]),
      pairs: (Array.isArray(pr.minimal_pairs) ? pr.minimal_pairs : []).map(gs).filter(Boolean),
      prompts: prompts, p1: prompts[0] || '', mistakes: mistakes,
      instr: gs(sp.instruction_vi) || gs(spp && typeof spp === 'object' ? spp.instruction_vi : ''),
      tip: gs(lesson.lesson_tip),
    };
  }
  function gWords(f, n) { return f.words.slice(0, n).map(function (w) { return '“' + w + '”'; }).join(', '); }
  function gWhere(f) { return f.place ? (f.situation ? f.place + ' (' + f.situation + ')' : f.place) : (f.situation || f.title); }
  function gModeLine(f, seed) {
    if (f.mode === 'immersion') return gPick(['Cố gắng nghĩ thẳng bằng tiếng Anh, đừng dịch từng câu trong đầu.', 'Nếu quên từ, hãy diễn đạt vòng bằng tiếng Anh thay vì dừng lại.', 'Hãy nói liền mạch như đang trò chuyện thật, chấp nhận vài lỗi nhỏ.'], seed, 'm');
    if (f.mode === 'balanced') return gPick(['Ưu tiên nói bằng tiếng Anh; bí ý thì nói những gì bạn chắc trước rồi thêm dần.', 'Đừng chờ câu hoàn hảo, nói ra trước rồi tự sửa lại cho tự nhiên hơn.', 'Hãy cố gắng nói cả câu, nếu vấp thì nói lại từ đầu cụm từ đó.'], seed, 'm');
    return gPick(['Lần đầu cứ nói chậm và rõ từng cụm, sai cũng không sao.', 'Hãy tách câu thành từng cụm ngắn, nói chắc từng cụm rồi mới ghép lại.', 'Nghe mẫu một lần, nhẩm theo khẽ, rồi mới nói to cả câu.'], seed, 'm');
  }
  var G_APPROACHES = [
    { id: 'mission', icon: '🎭', name: 'Nhiệm vụ nhập vai', ok: function (f) { return f.lines.length >= 2; }, build: function (f, s) {
      var YOU = /^(you|me|i|learner|student|bạn|tôi)$/i;
      var you = f.speakers.filter(function (x) { return YOU.test(x); })[0];
      var me = you || f.speakers[1] || f.speakers[0] || 'nhân vật chính';
      var other = f.speakers.filter(function (x) { return x !== me; })[0] || 'người đối diện';
      var meName = YOU.test(me) ? 'bạn (vai “' + me + '”)' : me;
      return {
        hook: gPick([YOU.test(me) ? 'Hôm nay bạn không chỉ học: bạn là người trực tiếp lên tiếng ở ' + gWhere(f) + '.' : 'Hôm nay bạn không chỉ học, bạn sẽ "vào vai" ' + me + ' ở ' + gWhere(f) + '.', 'Tưởng tượng bạn đang đứng ở ' + gWhere(f) + ' và người cần lên tiếng chính là bạn.', 'Nhiệm vụ của bạn: xử lý trọn vẹn tình huống ở ' + gWhere(f) + ' bằng tiếng Anh.'], s, 'h'),
        steps: [
          { title: 'Quan sát cảnh', action: 'Đọc tình huống' + (f.sit1 ? ' “' + f.sit1 + '”' : '') + ' và nghe hội thoại một lượt, chỉ để nắm ai cần gì.' },
          { title: 'Nhặt "vũ khí"', action: 'Thuộc ' + (f.words.length ? gWords(f, 3) : 'các từ khóa của bài') + ' — đây là những từ ' + meName + ' dùng nhiều nhất.' },
          { title: 'Tập lời thoại', action: 'Đọc to phần của ' + meName + ', chú ý câu ' + (gQuote(f.keyLine) || 'quan trọng nhất') + '.' },
          { title: 'Diễn thật', action: 'Che lời thoại, tự nói phần của ' + meName + ' khi ' + other + ' hỏi. Ghi âm lại nếu được.' },
        ],
        coach: (YOU.test(me) ? 'Bạn sẽ nói phần của chính mình trong hội thoại. ' : 'Bạn sẽ đóng vai ' + me + '. ') + (f.keyLine ? 'Câu quan trọng nhất cần nói được là: ' + gDot(f.keyLine) + ' ' : '') + gModeLine(f, s) + ' Khi đã trôi chảy, hãy thử đổi một chi tiết nhỏ như tên, giờ hay số lượng rồi nói lại.',
        challenge: 'Đóng vai trọn tình huống một lần mà không nhìn lời thoại.',
      };
    } },
    { id: 'detective', icon: '🕵️', name: 'Thám tử săn lỗi sai', ok: function (f) { return f.mistakes.length >= 1 || !!f.gMistake; }, build: function (f, s) {
      var m = f.mistakes[0], mtxt = m ? gs(m.common_mistake) : f.gMistake;
      return {
        hook: gPick(['Người Việt hay "vấp" ở vài chỗ trong bài này. Hôm nay bạn là thám tử đi tìm chúng trước khi chúng tìm ra bạn.', 'Bài này giấu vài cái bẫy quen thuộc với người Việt. Tìm ra bẫy là bạn đã giỏi hơn một nửa.'], s, 'h'),
        steps: [
          { title: 'Đọc hồ sơ vụ án', action: 'Lướt từ vựng và ngữ pháp, để ý các dòng ⚠️ lỗi thường gặp.' },
          { title: 'Manh mối số 1', action: (m ? '“' + gs(m.word) + '”: ' : '') + gDot(mtxt) },
          f.gTitle ? { title: 'Manh mối số 2', action: 'Điểm ngữ pháp “' + f.gTitle + '”' + (f.gStruct ? ' theo khuôn ' + f.gStruct : '') + '. Tìm nó trong hội thoại.' } : { title: 'Truy vết', action: 'Tìm các từ mới trong hội thoại và xem chúng được dùng thế nào.' },
          { title: 'Phá án', action: 'Làm phần Luyện tập và Mini quiz, câu nào sai thì quay lại đúng "manh mối" đó.' },
        ],
        coach: 'Trong bài này có một lỗi người Việt rất hay mắc: ' + gDot(mtxt) + ' ' + (f.keyLine ? 'Hãy nói thật chuẩn câu: ' + gDot(f.keyLine) + ' ' : '') + gModeLine(f, s) + ' Nghe lại bản ghi của mình và tự bắt lỗi trước khi xem đáp án.',
        challenge: 'Tự đặt 2 câu mới dùng đúng chỗ dễ sai nhất của bài.',
      };
    } },
    { id: 'shadow', icon: '🎧', name: 'Nghe và nói đuổi', ok: function (f) { return f.lines.length >= 3; }, build: function (f, s) {
      return {
        hook: gPick(['Cách người bản xứ học nói rất đơn giản: nghe thật nhiều và nói đuổi theo. Bài ' + f.title + ' rất hợp để thử cách này.', 'Hôm nay tai sẽ dẫn đường cho miệng: nghe kỹ hội thoại rồi nói đuổi theo từng câu.'], s, 'h'),
        steps: [
          { title: 'Nghe không nhìn chữ', action: 'Bật audio hội thoại, đoán xem ' + (f.speakers.length ? f.speakers.slice(0, 2).join(' và ') : 'hai người') + ' đang giải quyết chuyện gì.' },
          { title: 'Nghe có chữ', action: 'Đọc theo lời thoại, gạch chân ' + (f.words.length ? gWords(f, 3) : 'các từ mới') + '.' },
          { title: 'Nói đuổi', action: 'Bấm 🔊 từng câu, nói lặp lại ngay sau mẫu, bắt chước cả ngữ điệu.' },
          { title: 'Nói đè', action: 'Bật lại audio và nói cùng lúc với người đọc, không nhìn chữ.' },
        ],
        coach: 'Hãy nghe hội thoại một lần mà không nhìn chữ. Sau đó nói đuổi theo từng câu, bắt chước cả nhịp và ngữ điệu. ' + (f.firstLine ? 'Bắt đầu với câu: ' + gDot(f.firstLine) + ' ' : '') + gModeLine(f, s),
        challenge: 'Nói đè trọn đoạn hội thoại cùng audio mà không bị bỏ lại phía sau.',
      };
    } },
    { id: 'story', icon: '📖', name: 'Kể lại câu chuyện', ok: function (f) { return f.sitCount >= 1 && f.words.length >= 3; }, build: function (f, s) {
      return {
        hook: gPick(['Mỗi tình huống trong bài là một câu chuyện nhỏ ở ' + gWhere(f) + '. Hiểu câu chuyện thì nhớ từ rất lâu.', 'Thay vì học thuộc từng từ, hôm nay bạn sẽ biến bài học thành một câu chuyện của chính mình.'], s, 'h'),
        steps: [
          { title: 'Đọc truyện', action: 'Đọc ' + (f.sitCount > 1 ? f.sitCount + ' tình huống' : 'tình huống') + ' và hội thoại; tóm tắt bằng tiếng Việt trong 1 câu.' },
          { title: 'Chọn 3 từ', action: 'Chọn ' + gWords(f, 3) + ' làm "xương sống" của câu chuyện.' },
          { title: 'Kể lại', action: 'Kể lại chuyện bằng tiếng Anh trong 3–4 câu, dùng đủ 3 từ đã chọn.' },
          { title: 'Đổi góc nhìn', action: 'Kể lại lần nữa nhưng từ góc nhìn ' + (f.speakers[0] ? 'của ' + f.speakers[0] : 'nhân vật còn lại') + '.' },
        ],
        coach: 'Sau khi đọc xong hội thoại, hãy kể lại câu chuyện bằng tiếng Anh trong ba, bốn câu. Cố gắng dùng các từ ' + f.words.slice(0, 3).join(', ') + '. ' + gModeLine(f, s) + ' Kể lần hai sẽ luôn tự nhiên hơn lần một.',
        challenge: 'Kể lại câu chuyện trong 45 giây, dùng ít nhất 4 từ mới.',
      };
    } },
    { id: 'sprint', icon: '⏱️', name: 'Thử thách tốc độ', ok: function (f) { return f.words.length >= 4; }, build: function (f, s) {
      var mins = f.minutes || 15;
      return {
        hook: gPick(['Bài này chia thành các "hiệp" ngắn. Đặt đồng hồ và xem bạn chinh phục ' + f.title + ' nhanh đến đâu.', 'Không cần ngồi lâu: khoảng ' + mins + ' phút tập trung là đủ để làm chủ bài này.'], s, 'h'),
        steps: [
          { title: 'Hiệp 1 · 3 phút', action: 'Lướt ' + f.words.length + ' từ vựng, che nghĩa và tự đoán, lật lại kiểm tra.' },
          { title: 'Hiệp 2 · 4 phút', action: 'Nghe và đọc hội thoại, tìm nhanh các từ vừa học.' },
          { title: 'Hiệp 3 · 3 phút', action: f.gTitle ? 'Nắm khuôn “' + f.gTitle + '” và đặt ngay 2 câu.' : 'Đặt 2 câu với từ mới.' },
          { title: 'Hiệp chót', action: 'Làm Mini quiz, đặt mục tiêu đúng từ 80% trở lên.' },
        ],
        coach: 'Hãy tự bấm giờ một phút và trả lời gợi ý' + (f.p1 ? ': ' + gDot(f.p1) : ' trong bài.') + ' ' + gModeLine(f, s) + ' Hết giờ, nghe lại và nói thêm một lần nữa, lần này cố gắng không ngắt quãng.',
        challenge: 'Trong 1 phút nói được ít nhất 5 câu về chủ đề, dùng 3 từ mới.',
      };
    } },
    { id: 'teach', icon: '👩‍🏫', name: 'Dạy lại cho người khác', ok: function (f) { return !!f.gTitle; }, build: function (f, s) {
      return {
        hook: gPick(['Cách nhớ lâu nhất là dạy lại cho người khác. Học xong bài này, bạn sẽ là "giáo viên" giải thích “' + f.gTitle + '”.', 'Hôm nay bạn học để có thể giảng lại cho một người bạn, đó là cách hiểu sâu nhất.'], s, 'h'),
        steps: [
          { title: 'Hiểu khuôn câu', action: 'Đọc kỹ “' + f.gTitle + '”' + (f.gStruct ? ': ' + f.gStruct : '') + '.' },
          { title: 'Tìm ví dụ thật', action: 'Tìm 2 câu trong hội thoại dùng đúng khuôn này' + (f.gExample ? ', ví dụ ' + gQuote(f.gExample) : '') + '.' },
          { title: 'Giảng thử', action: 'Giải thích bằng tiếng Việt trong 3 câu: dùng khi nào, ghép ra sao, hay sai ở đâu.' },
          { title: 'Ra đề', action: 'Tự đặt 2 câu đố cho "học trò" rồi tự trả lời bằng tiếng Anh.' },
        ],
        coach: 'Điểm ngữ pháp trọng tâm hôm nay là ' + f.gTitle + '. ' + (f.gExample ? 'Ví dụ: ' + gDot(f.gExample) + ' ' : '') + 'Hãy nói một câu của riêng bạn theo đúng khuôn này. ' + gModeLine(f, s),
        challenge: 'Giải thích “' + f.gTitle + '” cho một người bạn và đưa 2 ví dụ của riêng bạn.',
      };
    } },
    { id: 'wordmap', icon: '🗺️', name: 'Bản đồ từ vựng', ok: function (f) { return f.words.length >= 5; }, build: function (f, s) {
      return {
        hook: gPick(['Từ vựng hôm nay sẽ không nằm rời rạc: bạn sẽ xếp chúng thành một tấm bản đồ quanh ' + gWhere(f) + '.', f.words.length + ' từ mới của bài là ' + f.words.length + ' "địa điểm" trên bản đồ. Hãy vẽ đường nối chúng lại.'], s, 'h'),
        steps: [
          { title: 'Đặt tâm bản đồ', action: 'Viết “' + (f.place || f.title) + '” ở giữa giấy hoặc trong đầu.' },
          { title: 'Chia nhánh', action: 'Xếp các từ ' + gWords(f, 5) + ' vào 2–3 nhóm: người, việc làm, đồ vật…' },
          { title: 'Gắn câu', action: 'Mỗi nhóm chọn 1 câu ví dụ từ bài để "neo" lại.' },
          { title: 'Đi một vòng', action: 'Nhìn bản đồ, nói một đoạn ngắn đi qua mọi nhánh.' },
        ],
        coach: 'Hãy nhìn danh sách từ và nói một câu cho mỗi nhóm từ. Ví dụ, bắt đầu với từ ' + gDot(f.words[0]) + ' ' + gModeLine(f, s) + ' Sau đó ghép các câu lại thành một đoạn ngắn.',
        challenge: 'Che danh sách từ, tự nhớ lại ít nhất ' + Math.min(f.words.length, 6) + ' từ và đặt câu với từng từ.',
      };
    } },
    { id: 'sound', icon: '👄', name: 'Chuẩn âm trước, nói sau', ok: function (f) { return !!f.prTarget; }, build: function (f, s) {
      return {
        hook: gPick(['Nói đúng nhưng phát âm lệch thì người nghe vẫn khó hiểu. Bài này bắt đầu từ âm “' + f.prTarget + '”.', 'Hôm nay ta "sửa miệng" trước: âm “' + f.prTarget + '” sẽ xuất hiện khắp bài ' + f.title + '.'], s, 'h'),
        steps: [
          { title: 'Làm quen âm', action: 'Đọc phần Phát âm, ' + (f.prTip ? 'chú ý: ' + gDot(f.prTip) : 'quan sát khẩu hình.') },
          f.pairs.length ? { title: 'Phân biệt cặp âm', action: 'Đọc to: ' + f.pairs.slice(0, 3).join(' · ') + '.' } : { title: 'Luyện chậm', action: 'Nói từng từ mới thật chậm, rõ âm cuối.' },
          { title: 'Đưa âm vào câu', action: 'Nói câu ' + (gQuote(f.prDrill || f.keyLine) || 'luyện tập') + ' ba lần, nhanh dần.' },
          { title: 'Vào hội thoại', action: 'Đọc to hội thoại, giữ đúng âm vừa luyện.' },
        ],
        coach: 'Trọng tâm phát âm của bài là ' + gDot(f.prTarget) + ' ' + (f.prTip ? gDot(f.prTip) + ' ' : '') + ((f.prDrill || f.keyLine) ? 'Hãy nói câu: ' + gDot((f.prDrill || f.keyLine)) + ' ' : '') + gModeLine(f, s),
        challenge: 'Ghi âm cả đoạn hội thoại và nghe lại xem âm “' + f.prTarget + '” đã chuẩn chưa.',
      };
    } },
  ];
  function lessonGuide(lesson) {
    lesson = lesson || {};
    var ai = lesson.study_guide_vi;
    if (ai && typeof ai === 'object' && (gs(ai.hook) || gs(ai.speaking_coach) || (Array.isArray(ai.steps) && ai.steps.length))) {
      var steps = (Array.isArray(ai.steps) ? ai.steps : []).map(function (x) { return typeof x === 'object' && x ? { title: gs(x.title), action: gs(x.action) } : { title: '', action: gs(x) }; }).filter(function (x) { return x.title || x.action; });
      return { source: 'ai', icon: '🧭', approach: gs(ai.approach) || Lx('vc.own_plan'), hook: gs(ai.hook), steps: steps, coach: gs(ai.speaking_coach), challenge: gs(ai.challenge) };
    }
    var f = gFacts(lesson), seed = f.seed;
    if ((gs(lesson.support_lang) || 'vi') !== 'vi') return { source: 'auto', icon: '🧭', approach: '', hook: '', steps: [], coach: f.instr ? gDot(f.instr) : '', challenge: '' };
    var pool = G_APPROACHES.filter(function (a) { try { return a.ok(f); } catch (e) { return false; } });
    if (!pool.length) {
      return { source: 'auto', icon: '🧭', approach: 'Học từng bước', hook: (f.title === 'bài học này' ? 'Bài học này' : 'Bài ' + f.title) + ' giúp bạn xử lý một tình huống thật bằng tiếng Anh.',
        steps: [{ title: 'Đọc', action: 'Đọc phần giới thiệu và hội thoại.' }, { title: 'Học từ', action: 'Học các từ mới và câu mẫu.' }, { title: 'Nói', action: 'Nói lại các câu mẫu thật rõ.' }],
        coach: (f.instr ? gDot(f.instr) + ' ' : '') + (f.p1 ? 'Gợi ý để bắt đầu: ' + gDot(f.p1) + ' ' : '') + gModeLine(f, seed), challenge: 'Tự nói lại 3 câu quan trọng nhất của bài mà không nhìn.' };
    }
    var a = pool[gHash(seed) % pool.length], g = a.build(f, seed);
    if (f.tip && gHash(seed + 'tip') % 2 === 0) g.challenge = g.challenge + ' Mẹo: ' + gDot(f.tip);
    var fix = function (t) { return gs(t).replace(/([.!?…])”\./g, '$1”').replace(/([.!?…])\./g, '$1'); };
    return { source: 'auto', icon: a.icon, approach: a.name, hook: fix(g.hook), steps: g.steps.filter(Boolean).map(function (x) { return { title: x.title, action: fix(x.action) }; }), coach: fix(g.coach), challenge: fix(g.challenge) };
  }
  function lessonGuidanceVi(lesson) {
    var g = lessonGuide(lesson), nar = narration(lesson);
    var parts = [g.hook, g.coach || '', g.challenge ? nar.challenge + ': ' + gDot(g.challenge) : ''];
    if (!g.coach) parts.splice(1, 0, g.steps.map(function (s, i) { return nar.step(i + 1) + (s.title ? ', ' + s.title : '') + ': ' + gDot(s.action); }).join(' '));
    return parts.map(gDot).filter(Boolean).join(' ');
  }
  function imagePromptRequest(lesson) {
    var compact = JSON.stringify({ title: lesson.title, place: lesson.place, situation: lesson.situation, introduction_en: lesson.introduction_en,
      vocabulary: (lesson.vocabulary || []).map(function (v) { return v && v.word; }).slice(0, 10),
      situations: (lesson.situations || []).map(function (s) { return s && { title: s.title, context_en: s.context_en }; }).slice(0, 6), image_scene: lesson.image_scene });
    return 'Create ONE production-ready English-learning illustration prompt for FLUX.2 Klein 4B based on this lesson. Return a JSON object with exactly one key named prompt. The prompt must be in English, under 120 words. No text, letters, logos, watermark, UI, poster, fake statistics. Make a clear realistic educational scene that helps a learner understand the lesson immediately. Lesson: ' + compact;
  }

  var STEPS = ['vip', 'prepare', 'generate', 'validate', 'image', 'save', 'audio', 'sync', 'done'].map(function (id) {
    return { id: id, get label() { return Lx('hh.step_' + id); } };
  });

  function apiErrorVi(e, what) {
    if (!e) return Lx('vc.failed', { what: what });
    if (e.kind === 'network' || e.kind === 'timeout') return Lx('vc.net');
    if (e.httpStatus === 401) return Lx('vc.expired');
    if (e.name === 'LessonError') return explain(e);
    var m = e.data && e.data.message;
    return m ? redact(m) : Lx('vc.failed', { what: what });
  }

  async function createLesson(deps, request) {
    request = request || {};
    var ui = deps.ui, api = deps.api, result = { ok: false, jobId: '', lesson: null, image: 'none', saved: false, audio: { main: 'none', transcribe: 'none', alignment: 'none' } };
    function fail(step, message, extra) { ui.step(step, 'fail', message); return Object.assign(result, { failedStep: step, error: message }, extra || {}); }

    ui.step('vip', 'run');
    var ctx;
    try {
      ctx = await api.post('/api/vip/lesson/context', { topic: request.topic || '', client_request_id: request.requestId || uid(), resume_job_id: request.resumeJobId || '' });
    } catch (e) {
      if (e.httpStatus === 403 && e.data && e.data.vip === false) return fail('vip', Lx('vc.vip_only'), { code: 'vip_required' });
      return fail('vip', apiErrorVi(e, Lx('vc.what.check')), { code: e.kind || 'api', retry: 'restart' });
    }
    result.jobId = ctx.job_id;
    if (deps.onJob) deps.onJob(ctx.job_id, ctx);
    ui.step('vip', 'ok', ctx.resumed ? Lx('vc.resumed') : '');

    ui.step('prepare', 'run');
    var lesson = null, model = '', gemini = null;
    if (ctx.already_done && ctx.lesson) { lesson = ctx.lesson; ui.step('generate', 'skip', Lx('vc.already_made')); ui.step('validate', 'skip'); }
    try { gemini = deps.makeGemini(ctx); } catch (e) { return fail('prepare', explain(e)); }
    if (!lesson) {
      if (!gemini.keys().length) return fail('prepare', KIND_VI.no_key, { code: 'no_key', retry: 'resume' });
      if (!Array.isArray(ctx.models) || !ctx.models.length) return fail('prepare', KIND_VI.no_model, { code: 'no_model' });
    }
    var draft = null;
    try { draft = !lesson && deps.drafts ? await deps.drafts.get(ctx.job_id) : null; } catch (e) { draft = null; }
    ui.step('prepare', 'ok', ctx.context && ctx.context.place ? Lx('vc.context', { v: ctx.context.place }) : (ctx.topic ? Lx('vc.topic', { v: ctx.topic }) : ''));

    var feedback = '', rewrites = 0;
    while (!lesson) {
      var generated = draft; draft = null;
      if (generated && generated.lesson) {
        ui.step('generate', 'ok', Lx('vc.reused'));
      } else {
        ui.step('generate', 'run', rewrites ? Lx('vc.rewriting') : '');
        api.post('/api/vip/lesson/stage', { job_id: ctx.job_id, stage: 'GENERATING' }).catch(function () {});
        var genStart = Date.now(), genNote = rewrites ? Lx('vc.rewriting') : '';
        var genShow = function () { ui.step('generate', 'run', (genNote ? genNote + ' ' : '') + Lx('vc.seconds', { n: Math.round((Date.now() - genStart) / 1000) })); };
        var genTick = setInterval(genShow, 1000);
        try {
          var g = await gemini.generateJson(ctx.prompt + feedback, { label: 'lesson' });
          generated = { lesson: g.data, model: g.model };
        } catch (e) {
          clearInterval(genTick);
          var msg = explain(e);
          api.post('/api/vip/lesson/stage', { job_id: ctx.job_id, stage: 'FAILED', failed_step: 'generate', error: (e.kind || 'error') + ': ' + redact(e.message) }).catch(function () {});
          return fail('generate', msg, { code: e.kind || 'gemini', retry: 'resume' });
        }
        clearInterval(genTick);
        if (ctx.personal && (!generated.lesson.personal_plan || typeof generated.lesson.personal_plan !== 'object')) {
          generated.lesson.personal_plan = { objective: ctx.personal.objective || '', why_vi: ctx.personal.why_vi || '', recall_items: ctx.personal.review || [] };
        }
        try { if (deps.drafts) await deps.drafts.set(ctx.job_id, generated); } catch (e) {  }
        ui.step('generate', 'ok');
      }
      model = generated.model || '';
      ui.step('validate', 'run');
      try {
        var saved = await api.post('/api/vip/lesson/submit', { job_id: ctx.job_id, lesson: generated.lesson, model: model, defer_image: true });
        lesson = saved.lesson;
        try { if (deps.drafts) await deps.drafts.del(ctx.job_id); } catch (e) {}
        ui.step('validate', 'ok', (saved.repaired && saved.repaired.length) ? Lx('vc.repaired', { n: saved.repaired.length }) : Lx('vc.passed'));
      } catch (e) {
        var d = e.data || {};
        if (e.httpStatus === 422 && d.error_code === 'validation_failed') {
          try { if (deps.drafts) await deps.drafts.del(ctx.job_id); } catch (x) {}
          if (d.retryable && rewrites < 1) {
            rewrites++;
            feedback = '\n\nYOUR PREVIOUS ANSWER WAS REJECTED BY THE QUALITY CHECK (' + String(d.reason || '').slice(0, 120) + '). Write the complete lesson again and fix exactly that problem.';
            ui.step('validate', 'run', Lx('vc.not_passed') + ' ' + Lx('vc.asking_rewrite'));
            continue;
          }
          return fail('validate', Lx('vc.not_passed') + ' ' + Lx('vc.press_new'), { code: 'validation_failed', retry: 'new' });
        }
        if (e.httpStatus === 403 && d.vip === false) return fail('validate', Lx('vc.session_off'), { code: 'vip_required' });
        if (e.httpStatus === 404 || e.httpStatus === 409) {
          try { if (deps.drafts) await deps.drafts.del(ctx.job_id); } catch (x) {}
          return fail('validate', Lx('vc.job_invalid') + ' ' + Lx('vc.press_new'), { code: d.error_code || 'job', retry: 'new' });
        }
        return fail('validate', apiErrorVi(e, Lx('vc.what.save')) + ' ' + Lx('vc.content_kept'), { code: e.kind || 'api', retry: 'resume' });
      }
    }
    result.lesson = lesson;
    ui.lesson(ctx.job_id, lesson, { model: model });

    await finishLesson(deps, ctx.job_id, lesson, gemini, result, ctx.already_done ? ctx : null);
    return result;
  }

  async function finishLesson(deps, jobId, lesson, gemini, result, known) {
    var ui = deps.ui, imageBlob = null;
    result = result || { ok: false, jobId: jobId, lesson: lesson, image: 'none', saved: false, audio: { main: 'none', transcribe: 'none', alignment: 'none' } };

    ui.step('image', 'run');
    var imgStart = Date.now(), imgTick = setInterval(function () { ui.step('image', 'run', Lx('vc.seconds', { n: Math.round((Date.now() - imgStart) / 1000) })); }, 1000);
    try { imageBlob = await makeImage(deps, jobId, lesson, gemini, known); clearInterval(imgTick); result.image = 'ok'; ui.image(jobId, imageBlob); ui.step('image', 'ok'); }
    catch (e) { clearInterval(imgTick); result.image = 'fail'; result.imageError = apiErrorVi(e, Lx('vc.what.image')); ui.step('image', 'warn', result.imageError.replace(/[.\s]*$/, '.') + ' ' + Lx('vc.image_kept')); }

    ui.step('save', 'run');
    try { await deps.store.saveLesson(jobId, lesson, imageBlob); result.saved = true; ui.step('save', 'ok', Lx('vc.saved')); }
    catch (e) { result.saved = false; ui.step('save', 'warn', Lx('vc.save_fail')); }

    var au = await makeLessonAudio(deps, jobId, lesson, gemini, {});
    result.audio = { main: au.tts, transcribe: au.transcribe, alignment: au.alignment, ttsHttpRequestCount: au.httpRequestCount, error: au.error || '' };
    var audioOk = au.tts === 'ok', syncOk = au.alignment === 'ok';

    result.ok = true;
    var allOk = result.image === 'ok' && audioOk && syncOk && result.saved;
    ui.step('done', allOk ? 'ok' : 'warn',
      allOk ? Lx('vc.done_all')
        : (audioOk && !syncOk && result.image === 'ok' && result.saved) ? Lx('vc.done_nosync')
        : Lx('vc.done_partial'));
    return result;
  }

  async function makeImage(deps, jobId, lesson, gemini, known) {
    var info = known && known.image_status === 'READY' && known.image_url ? known : null;
    if (!info) {
      var prompt = '';
      if (gemini && gemini.keys().length) {
        try { var r = await gemini.generateJson(imagePromptRequest(lesson), { label: 'image-prompt', maxCalls: 2 }); prompt = String((r.data && (r.data.prompt || r.data.image_prompt)) || '').trim(); }
        catch (e) { prompt = ''; }
      }
      info = await deps.api.post('/api/vip/lesson/image', { job_id: jobId, image_prompt: prompt });
    }
    var blob = await deps.api.blob(info.image_url);
    if (!blob || !(blob.size > 1000) || (blob.type && !/^image\//.test(blob.type))) throw LessonError('bad_image', Lx('vc.bad_image'));
    return blob;
  }

  async function makeAudio(deps, jobId, lesson, gemini, kind) {
    try {
      var text = kind === 'vi' ? lessonGuidanceVi(lesson) : lessonAudioText(lesson);
      var a = await gemini.synthesize(text, { languageCode: kind === 'vi' ? narration(lesson).voice : 'en-US' });
      var blob = new Blob([a.bytes], { type: a.mime });
      deps.ui.audio(jobId, kind, blob, null);
      try { await deps.store.saveAudio(jobId, kind, blob); } catch (e) {  }
      return blob;
    } catch (e) {
      deps.ui.audio(jobId, kind, null, explain(e));
      if (deps.log) deps.log('[audio ' + kind + '] ' + (e.kind || '') + ' ' + redact(e.message));
      return null;
    }
  }


  var AUDIO_SCRIPT_VERSION = 3, AUDIO_TIMELINE_VERSION = 2, TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
  var TRANSCRIBE_LANGUAGE_HINT = ['vi-VN', 'en-US'];
  var GEMINI_ROOT = 'https://generativelanguage.googleapis.com/';
  var SINGLE_AUDIO_DEFAULTS = {
    single_tts_max_chars: 9000,
    single_tts_max_minutes: 25,
    transcribe_max_minutes: 30,
    transcribe_timeout_ms: 240000,
    chars_per_second: 14,
    tts_input_token_limit: 8192,
  };
  function singleLimits(gemini) { return Object.assign({}, SINGLE_AUDIO_DEFAULTS, (gemini && gemini.limits) || {}); }

  var VOICE_CATALOG_VERSION = 'gemini-prebuilt-2026-12';
  var MULTI_SPEAKER_VOICES = {
    female: ['Achernar', 'Aoede', 'Autonoe', 'Callirrhoe', 'Despina', 'Erinome', 'Gacrux', 'Kore', 'Laomedeia', 'Leda', 'Pulcherrima', 'Sulafat', 'Vindemiatrix', 'Zephyr'],
    male: ['Achird', 'Algenib', 'Algieba', 'Alnilam', 'Charon', 'Enceladus', 'Fenrir', 'Iapetus', 'Orus', 'Puck', 'Rasalgethi', 'Sadachbia', 'Sadaltager', 'Schedar', 'Umbriel', 'Zubenelgenubi'],
  };
  var PITCH_MIN_FRAMES = 8, PITCH_MAX_FRAMES = 100, VOICE_MIN_LINES = 3, VOICE_MIN_MS = 600, VOICE_MIN_FRAMES = 20, VOICE_WRONG_SCORE = 1, VOICE_WRONG_PITCH = 0.2, VOICE_SWAP_RATIO = 1.35, VOICE_SAME_SCORE = -0.3;
  var GENDERS = ['male', 'female'], CHANNEL_OF = { male: 'S1', female: 'S2' }, TEACHER_GENDER = { lily: 'female', leo: 'male' };
  var NARRATOR_SPEAKERS = ['teacher', 'narrator'];
  var CONTEXT_STYLE = 'calm, clear storytelling', DEFAULT_LINE_STYLE = 'natural, conversational', STYLE_MAX = 90;
  var CONDENSE_ORDER = ['dialogue_context'];
  var RECENT_PAIRS = [], RECENT_LIMIT = 6;
  function wordRx(words) { return new RegExp('(?<![\\p{L}\\p{N}_])(' + words + ')(?![\\p{L}\\p{N}_])', 'iu'); }
  var FEMALE_NAME_WORDS = "mrs|ms|miss|madam|ma'am|lady|woman|girl|mother|mom|mum|wife|sister|daughter|aunt|grandma|grandmother|queen|princess|waitress|actress|hostess|stewardess|businesswoman|saleswoman|policewoman|anna|emma|lisa|sarah|mary|linda|lucy|kate|katie|amy|sophie|sophia|sofia|olivia|emily|jessica|jennifer|laura|julia|julie|nina|mia|lily|rose|grace|chloe|hannah|alice|helen|maria|anne|jane|susan|rachel|rebecca|claire|ella|zoe|eva|sara|nancy|karen|amanda|megan|natalie|victoria|isabella|charlotte|amelia|ava|abigail|elizabeth|jenny|tina|diana|fiona|lucia|elena|anya|olga|fatima|aisha|priya|ananya|yuki|sakura|aiko|hana|mei|lan|mai|hoa|hương|huong|thảo|thao|ngọc|ngoc|trang|thu|thúy|thuy|phương|phuong|vy|nhung|hằng|quỳnh|quynh|uyên|uyen|yến|hạnh|hanh|nga|loan|trinh|nhi|tuyết|tuyet|ánh|oanh";
  var MALE_NAME_WORDS = "mr|sir|man|boy|father|dad|husband|brother|son|uncle|grandpa|grandfather|king|prince|waiter|steward|businessman|salesman|policeman|john|tom|david|james|michael|peter|paul|mark|mike|ben|jack|daniel|robert|william|richard|kevin|brian|jason|ryan|eric|adam|leo|max|harry|oliver|noah|liam|lucas|ethan|henry|george|nick|steve|tony|frank|luke|matthew|andrew|joseph|thomas|charles|edward|jake|joe|bob|bill|dan|ian|owen|kyle|carlos|juan|pedro|luis|diego|marco|paolo|hans|ivan|sergei|omar|ali|ahmed|raj|arjun|rahul|ken|kenji|hiro|takeshi|nam|hùng|hung|tuấn|tuan|dũng|quang|huy|khoa|hoàng|hoang|phong|thắng|thang|đức|duc|việt|viet|trung|tùng|tung|sơn|cường|cuong|hiếu|hieu|đạt|dat|kiên|kien|toàn|toan|vinh|lâm|lam";
  var FEMALE_HINT = wordRx(FEMALE_NAME_WORDS), MALE_HINT = wordRx(MALE_NAME_WORDS);
  function clip(t, limit) {
    if (t.length <= limit) return t;
    t = t.slice(0, limit);
    var i = t.lastIndexOf(' ');
    return (i >= 0 ? t.slice(0, i) : t).replace(/[ ,]+$/, '');
  }
  function styleText(v, limit) {
    var t = gs(String(v == null ? '' : v).replace(/[^\p{L}\p{M}\p{N}\s,'-]|[_\d]/gu, ' ')).replace(/^[\s,'-]+|[\s,'-]+$/g, '').toLowerCase();
    return clip(t, limit || STYLE_MAX);
  }
  function cueText(v) { return styleText(v, 48); }
  function lineCue(t) {
    if (!t || typeof t !== 'object') return '';
    var e = cueText(t.emotion), d = cueText(t.delivery);
    if (!e || d.indexOf(e) >= 0) return d;
    if (!d || e.indexOf(d) >= 0) return e;
    return e + ', ' + d;
  }
  function normGender(v) {
    v = gs(v).toLowerCase();
    if (/^[fw]/.test(v) || v === 'nữ' || v === 'nu' || v === 'girl') return 'female';
    if (/^m/.test(v) || v === 'nam' || v === 'boy') return 'male';
    return '';
  }
  function guessGender(name) {
    var n = gs(name);
    if (!n) return '';
    var f = FEMALE_HINT.exec(n), m = MALE_HINT.exec(n);
    if (f && !m) return 'female';
    if (m && !f) return 'male';
    if (f && m) return f.index < m.index ? 'female' : 'male';
    return '';
  }
  function isNarrator(name) { return NARRATOR_SPEAKERS.indexOf(gs(name).toLowerCase()) >= 0; }
  function slug(name) { return name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}_]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'x'; }
  function resolveTeacher(v) {
    var id = gs(v && typeof v === 'object' ? (v.id || v.teacher) : v).toLowerCase();
    if (!TEACHER_GENDER[id]) id = 'lily';
    return { id: id, gender: TEACHER_GENDER[id] };
  }
  function teacherNarrator() {
    try {
      var t = root.AppWebView && root.AppWebView.teacher && root.AppWebView.teacher.get();
      if (t) return resolveTeacher(t);
    } catch (e) {}
    return resolveTeacher(null);
  }
  function declaredCharacters(lesson) {
    var out = [];
    (Array.isArray(lesson.characters) ? lesson.characters : []).forEach(function (c) {
      if (!c || typeof c !== 'object') return;
      var name = gs(c.name || c.speaker), cid = gs(c.character_id || c.id);
      if (!name && !cid) return;
      out.push({ character_id: cid, name: name, gender: normGender(c.gender), personality: gs(c.personality).slice(0, 160), speaking_style: styleText(c.speaking_style || c.style, 60) });
    });
    return out;
  }
  function turnKey(scene, turn) { return scene.source.charAt(0) + scene.situation_index + ':' + turn.line_index; }
  function characterRegistry(lesson) {
    lesson = lesson && typeof lesson === 'object' ? lesson : {};
    var declared = declaredCharacters(lesson), byId = {}, chars = {}, order = [], errors = [], warnings = [], turns = {}, stated = {};
    declared.forEach(function (c) { if (c.character_id) byId[c.character_id] = c; });
    var err = function (code) { if (errors.indexOf(code) < 0) errors.push(code); };
    var resolve = function (t, where) {
      var name = gs(t.speaker), cid = gs(t.character_id), g = normGender(t.gender);
      var decl = cid ? byId[cid] || null : null;
      if (!decl && name) {
        var same = declared.filter(function (c) { return c.name.toLowerCase() === name.toLowerCase(); });
        if (same.length > 1 && !cid) { err('ambiguous_name:' + name); return ''; }
        decl = same[0] || null;
      }
      if (declared.length && !decl) { err('undeclared_speaker:' + (name || cid || where)); return ''; }
      if (decl) {
        cid = cid || decl.character_id || 'c-' + slug(decl.name);
        if (name && decl.name && name.toLowerCase() !== decl.name.toLowerCase()) { err('id_name_conflict:' + cid); return ''; }
        name = name || decl.name;
        if (g && decl.gender && g !== decl.gender) { err('gender_conflict:' + cid); return ''; }
        g = g || decl.gender;
      }
      if (!name) { err('missing_speaker:' + where); return ''; }
      if (isNarrator(name)) { err('narrator_in_dialogue:' + where); return ''; }
      cid = cid || 'c-' + slug(name);
      if (!g) { err('missing_gender:' + name); return ''; }
      var cur = chars[cid];
      if (cur) {
        if (stated[cid] !== g) { err('gender_conflict:' + cid); return ''; }
        if (cur.name.toLowerCase() !== name.toLowerCase()) { err('id_name_conflict:' + cid); return ''; }
        return cid;
      }
      stated[cid] = g;
      var hint = guessGender(name);
      if (hint && hint !== g) { warnings.push('name_gender_mismatch:' + name); g = hint; }
      chars[cid] = { character_id: cid, name: name, gender: g, personality: decl ? decl.personality : '', speaking_style: decl ? decl.speaking_style : '', voice_channel: CHANNEL_OF[g] };
      order.push(cid);
      return cid;
    };
    lessonDialogueScenes(lesson).forEach(function (sc) {
      var seen = [];
      sc.turns.forEach(function (t) {
        var cid = resolve(t.raw, sc.source + '[' + sc.situation_index + '].' + t.line_index);
        if (cid) { turns[turnKey(sc, t)] = cid; if (seen.indexOf(cid) < 0) seen.push(cid); }
      });
      if (sc.source === 'situations' && seen.length !== 2) err('participants:' + (sc.situation_index + 1) + ':' + seen.length);
    });
    return { characters: order.map(function (c) { return chars[c]; }), errors: errors, warnings: warnings, turns: turns };
  }
  function turnStyle(cue, ch) {
    var parts = [];
    [gs(cue), gs(ch && ch.speaking_style)].forEach(function (p) {
      if (p && !parts.some(function (x) { return x.toLowerCase().indexOf(p.toLowerCase()) >= 0; })) parts.push(p);
    });
    return clip(parts.join(', '), STYLE_MAX) || DEFAULT_LINE_STYLE;
  }
  function randomIndex(n) {
    try {
      var c = root.crypto || (typeof crypto !== 'undefined' ? crypto : null);
      if (c && c.getRandomValues) { var a = new Uint32Array(1); c.getRandomValues(a); return a[0] % n; }
    } catch (e) {}
    return Math.floor(Math.random() * n);
  }
  function catalogPools(catalog) {
    var pools = { male: [], female: [] };
    GENDERS.forEach(function (g) {
      var listed = catalog && typeof catalog === 'object' && Array.isArray(catalog[g]) ? catalog[g] : MULTI_SPEAKER_VOICES[g];
      listed.forEach(function (v) {
        var hit = MULTI_SPEAKER_VOICES[g].filter(function (x) { return x.toLowerCase() === String(v).toLowerCase(); })[0];
        if (hit && pools[g].indexOf(hit) < 0) pools[g].push(hit);
      });
    });
    return pools;
  }
  function validVoiceProfile(p, catalog) {
    if (!p || typeof p !== 'object') return false;
    var pools = catalogPools(catalog);
    return pools.male.indexOf(p.male_voice_id) >= 0 && pools.female.indexOf(p.female_voice_id) >= 0 && p.male_voice_gender === 'male' && p.female_voice_gender === 'female';
  }
  function selectVoicePair(catalog) {
    var pools = catalogPools(catalog);
    if (!pools.male.length || !pools.female.length) throw LessonError('no_voice', Lx('vc.no_voice_pair'), { ttsInfo: { httpRequestCount: 0, status: 'not_sent' }, ttsStatus: 'failed' });
    var pairs = [];
    pools.male.forEach(function (m) { pools.female.forEach(function (f) { pairs.push([m, f]); }); });
    var fresh = pairs.filter(function (p) { return !RECENT_PAIRS.some(function (r) { return r[0] === p[0] && r[1] === p[1]; }); });
    if (!fresh.length) fresh = pairs;
    var pick = fresh[randomIndex(fresh.length)];
    RECENT_PAIRS.push(pick);
    if (RECENT_PAIRS.length > RECENT_LIMIT) RECENT_PAIRS.splice(0, RECENT_PAIRS.length - RECENT_LIMIT);
    return { male_voice_id: pick[0], female_voice_id: pick[1], male_voice_gender: 'male', female_voice_gender: 'female',
      catalog_version: (catalog && catalog.version) || VOICE_CATALOG_VERSION, catalog_source: (catalog && catalog.source) || 'registry', selected_at: Date.now() };
  }
  function voicePlan(script, profile) {
    var segs = ((script && script.segments) || []).filter(function (x) { return x && typeof x === 'object'; });
    var genders = GENDERS.filter(function (g) { return segs.some(function (x) { return x.gender === g; }); });
    var voiceOf = { male: profile.male_voice_id, female: profile.female_voice_id };
    var speakers = genders.map(function (g) { return { speaker: CHANNEL_OF[g], voice: voiceOf[g], gender: g }; });
    var channelMap = {};
    ((script && script.characters) || []).forEach(function (c) { channelMap[c.character_id] = c.voice_channel; });
    return { mode: speakers.length === 2 ? 'multi' : 'single', speakers: speakers, voice: speakers.length === 1 ? speakers[0].voice : '',
      turns: segs.map(function (x) { return { text: x.text, speaker: x.channel, style: gs(x.style) }; }), voice_identities: speakers.length,
      channel_map: channelMap, voice_profile: Object.assign({}, profile) };
  }
  function voiceLabel(plan) { return plan.mode === 'multi' ? plan.speakers.map(function (x) { return x.speaker + '=' + x.voice; }).join('+') : plan.voice; }
  function checkPlan(plan) {
    var turns = plan && Array.isArray(plan.turns) ? plan.turns : [];
    if (!turns.length || turns.some(function (t) { return !gs(t.text); })) return Lx('vc.kind.bad_audio');
    var sp = plan.speakers || [];
    if (plan.mode === 'multi') {
      var tags = sp.map(function (x) { return x.speaker; });
      if (tags.join(',') !== 'S1,S2' || !sp[0].voice || !sp[1].voice || sp[0].voice === sp[1].voice) return Lx('vc.no_voice_pair');
      if (turns.some(function (t) { return tags.indexOf(t.speaker) < 0; })) return Lx('vc.characters_invalid');
      return '';
    }
    return plan.mode === 'single' && plan.voice && sp.length === 1 ? '' : Lx('vc.no_voice_pair');
  }
  function isSpeechMetadataModel(model) {
    var m = /gemini-(\d+)(?:\.(\d+))?/.exec(String(model).toLowerCase());
    return !!m && (+m[1] > 3 || (+m[1] === 3 && +(m[2] || 0) >= 8));
  }

  function lessonDialogueScenes(lesson) {
    lesson = lesson || {};
    var sits = (Array.isArray(lesson.situations) ? lesson.situations : []), scenes = [], total = 0;
    sits.forEach(function (st, i) {
      if (!st || typeof st !== 'object') return;
      var turns = [];
      (Array.isArray(st.dialogue) ? st.dialogue : []).forEach(function (t, j) { if (t && typeof t === 'object' && gs(t.text)) turns.push({ speaker: gs(t.speaker), text: gs(t.text), cue: lineCue(t), line_index: j, raw: t }); });
      total += turns.length;
      scenes.push({ situation_index: i, title: gs(st.title), context_vi: gs(st.context_vi), context_en: gs(st.context_en), turns: turns, source: 'situations', raw: st });
    });
    if (!total && Array.isArray(lesson.dialogue)) {
      var turns = [];
      lesson.dialogue.forEach(function (t, j) { if (t && typeof t === 'object' && gs(t.text)) turns.push({ speaker: gs(t.speaker), text: gs(t.text), cue: lineCue(t), line_index: j, raw: t }); });
      if (turns.length) scenes = [{ situation_index: 0, title: '', context_vi: '', context_en: '', turns: turns, source: 'dialogue', raw: null }];
    }
    return scenes;
  }
  function dialogueSegmentId(scene, turn) { return scene.source === 'dialogue' ? 'dlg-root-l' + (turn.line_index + 1) : 'dlg-s' + (scene.situation_index + 1) + '-l' + (turn.line_index + 1); }
  function contextSegmentId(scene) { return 'ctx-s' + (scene.situation_index + 1); }

  function finishScript(segs, base) {
    segs.forEach(function (x, i) { x.sequence = i + 1; });
    var ttsText = segs.map(function (x) { return x.text; }).join('\n\n');
    return Object.assign({}, base, { version: AUDIO_SCRIPT_VERSION, audio_script_version: AUDIO_SCRIPT_VERSION, segments: segs, ttsText: ttsText, charCount: ttsText.length,
      expectedDurationHint: Math.round(ttsText.length / SINGLE_AUDIO_DEFAULTS.chars_per_second * 1000) });
  }

  function buildLessonAudioScript(lesson, teacher) {
    lesson = lesson || {};
    var segs = [], nar = narration(lesson);
    var tch = resolveTeacher(teacher != null ? teacher : lesson.narrator != null ? lesson.narrator : teacherNarrator());
    var reg = characterRegistry(lesson), chars = {};
    reg.characters.forEach(function (c) { chars[c.character_id] = c; });
    var voice = { character_id: 'teacher-' + tch.id, gender: tch.gender, channel: CHANNEL_OF[tch.gender] };
    function add(seg) { seg.text = gDot(seg.text); if (gs(seg.text)) segs.push(seg); }
    lessonDialogueScenes(lesson).forEach(function (sc) {
      var section = sc.source === 'dialogue' ? 'dialogue' : 'situation-' + (sc.situation_index + 1);
      if (sc.source === 'situations' && (sc.context_vi || sc.context_en)) {
        add(Object.assign({ id: contextSegmentId(sc), type: 'dialogue_context', language: sc.context_vi ? nar.voice : 'en-US', section_id: section, speaker: 'Narrator' }, voice,
          { style: CONTEXT_STYLE, situation_index: sc.situation_index, text: sc.context_vi || sc.context_en, source_path: 'situations[' + sc.situation_index + '].' + (sc.context_vi ? 'context_vi' : 'context_en') }));
      }
      sc.turns.forEach(function (t) {
        var c = chars[reg.turns[turnKey(sc, t)] || ''] || null;
        add({ id: dialogueSegmentId(sc, t), type: 'dialogue_line', language: 'en-US', section_id: section, speaker: t.speaker || (c ? c.name : ''),
          character_id: c ? c.character_id : '', gender: c ? c.gender : '', channel: c ? c.voice_channel : '', cue: t.cue, style: turnStyle(t.cue, c),
          situation_index: sc.situation_index, line_index: t.line_index, text: t.text,
          source_path: sc.source === 'dialogue' ? 'dialogue[' + t.line_index + ']' : 'situations[' + sc.situation_index + '].dialogue[' + t.line_index + ']' });
      });
    });
    return finishScript(segs, { teacher: tch, characters: reg.characters, character_errors: reg.errors, character_warnings: reg.warnings, condensed: [] });
  }

  function utf8Len(t) { return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(t).length : unescape(encodeURIComponent(t)).length; }
  function estimateTokens(script) {
    return ((script && script.segments) || []).reduce(function (n, x) { return n + Math.ceil(utf8Len(gs(x.text)) / 3) + Math.ceil(gs(x.style).length / 4) + 6; }, 0);
  }
  function fitScript(script, limits) {
    limits = Object.assign({}, SINGLE_AUDIO_DEFAULTS, limits || {});
    var segs = ((script && script.segments) || []).map(function (x) { return Object.assign({}, x); }), dropped = [];
    var base = function (sc) { var b = Object.assign({}, sc); delete b.segments; return b; };
    var out = finishScript(segs, base(script || {}));
    CONDENSE_ORDER.forEach(function (kind) {
      while (out.charCount > limits.single_tts_max_chars || estimateTokens(out) > limits.tts_input_token_limit) {
        var idx = -1;
        segs.forEach(function (x, i) { if (x.type === kind) idx = i; });
        if (idx < 0) break;
        dropped.push(segs.splice(idx, 1)[0].id);
        out = finishScript(segs, base(out));
      }
    });
    out.condensed = ((script && script.condensed) || []).concat(dropped);
    return out;
  }

  function preflightSingleTts(script, limits) {
    limits = Object.assign({}, SINGLE_AUDIO_DEFAULTS, limits || {});
    if (!script || !script.segments || !script.segments.length || !gs(script.ttsText)) return { ok: false, code: 'empty_script', message: Lx('vc.script_empty') };
    var errs = (script.character_errors || []).slice();
    if (!errs.length && script.segments.some(function (x) { return x.channel !== 'S1' && x.channel !== 'S2'; })) errs = ['unmapped_segment'];
    if (errs.length) return { ok: false, code: 'bad_characters', message: Lx('vc.characters_invalid') };
    if (script.charCount > limits.single_tts_max_chars) return { ok: false, code: 'too_long', message: Lx('vc.too_long_chars', { n: script.charCount, max: limits.single_tts_max_chars }) };
    var est = script.charCount / limits.chars_per_second / 60;
    if (est > limits.single_tts_max_minutes) return { ok: false, code: 'too_long', message: Lx('vc.too_long_minutes', { n: Math.round(est), max: limits.single_tts_max_minutes }) };
    var tokens = estimateTokens(script);
    if (tokens > limits.tts_input_token_limit) return { ok: false, code: 'too_long', message: Lx('vc.too_many_tokens', { n: tokens, max: limits.tts_input_token_limit }) };
    return { ok: true, estimatedMinutes: est, estimatedTokens: tokens };
  }

  async function createSingleLessonAudio(gemini, script, opts) {
    opts = opts || {};
    var none = { ttsInfo: { httpRequestCount: 0, status: 'not_sent' }, ttsStatus: 'failed' };
    var pre = preflightSingleTts(script, singleLimits(gemini));
    if (!pre.ok) throw LessonError(pre.code, pre.message, none);
    if (!gemini || typeof gemini.synthesizeOnce !== 'function') throw LessonError('bad_audio', Lx('vc.kind.bad_audio'), none);
    var catalog = gemini.voiceCatalog || null;
    var profile = opts.profile || selectVoicePair(catalog);
    if (!validVoiceProfile(profile, catalog)) throw LessonError('no_voice', Lx('vc.no_voice_pair'), none);
    var plan = voicePlan(script, profile);
    var a = await gemini.synthesizeOnce(plan, { jobId: opts.jobId, onHttpRequest: opts.onHttpRequest });
    return { bytes: a.bytes, mime: a.mime, seconds: a.seconds, sourceMime: a.sourceMime, model: a.model, voice: a.voice, finishReason: a.info && a.info.finishReason,
      voiceSplit: a.voiceSplit || '', httpRequestCount: a.httpRequestCount || 1, speakers: plan.voice_identities, mode: plan.mode, plan: plan, profile: profile };
  }

  function offsetMs(v) {
    if (v == null || v === '') return NaN;
    if (typeof v === 'number') return Math.round(v * 1000);
    if (typeof v === 'object') return Math.round((parseFloat(v.seconds || 0) + parseFloat(v.nanos || 0) / 1e9) * 1000);
    var m = String(v).trim().match(/^(-?\d+(?:\.\d+)?)\s*(ms|s)?$/i);
    if (!m) return NaN;
    return Math.round(parseFloat(m[1]) * (String(m[2] || 's').toLowerCase() === 'ms' ? 1 : 1000));
  }
  function parseTranscribeWords(d) {
    var words = [], text = '';
    (d && Array.isArray(d.steps) ? d.steps : []).forEach(function (st) {
      (st && Array.isArray(st.content) ? st.content : []).forEach(function (c) {
        if (c && typeof c.text === 'string') text += (text ? ' ' : '') + c.text;
        (c && Array.isArray(c.annotations) ? c.annotations : []).forEach(function (a) {
          if (!a || (a.type && a.type !== 'word_info')) return;
          var s0 = offsetMs(a.start_offset != null ? a.start_offset : a.startOffset), e0 = offsetMs(a.end_offset != null ? a.end_offset : a.endOffset);
          var w = gs(a.text != null ? a.text : a.word);
          if (!w || !(s0 >= 0) || !(e0 >= s0)) return;
          words.push({ word: w, start_ms: s0, end_ms: e0, speaker: a.speaker || '' });
        });
      });
    });
    if (!text && d && typeof d.output_text === 'string') text = d.output_text;
    words.sort(function (a, b) { return a.start_ms - b.start_ms; });
    return { words: words, text: text };
  }
  async function geminiJson(fetchFn, url, init, ms, model) {
    var r = await fetchWithTimeout(fetchFn, url, init, ms);
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw httpError(r, d, model);
    return { r: r, d: d };
  }
  async function uploadAudioFile(fetchFn, key, blob, mime, ms, counter) {
    var size = blob.size;
    counter.upload++;
    var start = await fetchWithTimeout(fetchFn, GEMINI_ROOT + 'upload/v1beta/files', { method: 'POST', headers: {
      'x-goog-api-key': key, 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(size), 'X-Goog-Upload-Header-Content-Type': mime, 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: { display_name: 'lesson-audio' } }) }, ms);
    if (!start.ok) { var d0 = await start.json().catch(function () { return {}; }); throw httpError(start, d0, 'files'); }
    var uploadUrl = start.headers && start.headers.get && (start.headers.get('x-goog-upload-url') || start.headers.get('X-Goog-Upload-URL'));
    if (!uploadUrl) throw LessonError('upload_blocked', Lx('vc.upload_blocked'));
    counter.upload++;
    var up = await geminiJson(fetchFn, uploadUrl, { method: 'POST', headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize', 'Content-Length': String(size) }, body: blob }, ms, 'files');
    var file = up.d && (up.d.file || up.d);
    if (!file || !file.uri) throw LessonError('upload_failed', Lx('vc.upload_no_uri'));
    return file;
  }
  async function waitFileActive(fetchFn, key, file, sleep, ms) {
    for (var i = 0; i < 20 && file && file.state && file.state !== 'ACTIVE'; i++) {
      if (file.state === 'FAILED') throw LessonError('upload_failed', Lx('vc.upload_failed'));
      await sleep(1500);
      file = (await geminiJson(fetchFn, GEMINI_ROOT + 'v1beta/' + file.name, { method: 'GET', headers: { 'x-goog-api-key': key } }, ms, 'files')).d || file;
    }
    return file;
  }
  function transcribeBody(model, uri, mime, opts) {
    var tc = { mode: { type: 'verbatim', timestamp_granularities: ['word'] } };
    if (Array.isArray(opts.languageCodes) && opts.languageCodes.length) tc.language_codes = opts.languageCodes.slice();
    return { model: model, input: [{ type: 'audio', uri: uri, mime_type: mime }], generation_config: { transcription_config: tc } };
  }
  async function transcribeOnce(blob, opts) {
    opts = opts || {};
    var fetchFn = opts.fetch, sleep = opts.sleep || sleepMs, model = opts.model || transcribeModel();
    var ms = opts.timeoutMs || SINGLE_AUDIO_DEFAULTS.transcribe_timeout_ms;
    var counter = opts.counter || { upload: 0, transcribe: 0 };
    if (!blob || !(blob.size > 0)) throw LessonError('bad_audio', Lx('vc.kind.bad_audio'));
    if (opts.durationMs && opts.durationMs > (opts.maxMinutes || SINGLE_AUDIO_DEFAULTS.transcribe_max_minutes) * 60000) throw LessonError('too_long', Lx('vc.too_long_timing', { model: model }));
    var keys = (opts.keys || []).filter(Boolean);
    if (!keys.length) throw LessonError('no_key', Lx('vc.kind.no_key'));
    var mime = String(blob.type || 'audio/wav').split(';')[0].trim() || 'audio/wav', last = null;
    var codes = opts.languageCodes === undefined ? TRANSCRIBE_LANGUAGE_HINT.slice() : (Array.isArray(opts.languageCodes) ? opts.languageCodes.slice() : []);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i], file = null;
      try {
        file = await uploadAudioFile(fetchFn, key, blob, mime, ms, counter);
        file = await waitFileActive(fetchFn, key, file, sleep, ms);
        var post = function (langs) {
          counter.transcribe++;
          return geminiJson(fetchFn, GEMINI_ROOT + 'v1beta/interactions', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify(transcribeBody(model, file.uri, mime, { languageCodes: langs })) }, ms, model);
        };
        var res, usedCodes = codes;
        try { res = await post(codes); }
        catch (e1) {
          if (!(codes.length && e1.kind === 'bad_request')) throw e1;
          counter.language_fallback = (counter.language_fallback || 0) + 1;
          usedCodes = []; res = await post([]);
        }
        var d = res.d || {};
        for (var p = 0; p < 40 && d && d.id && /^(in_progress|queued|running|pending)$/i.test(String(d.status || '')); p++) {
          await sleep(2000);
          d = (await geminiJson(fetchFn, GEMINI_ROOT + 'v1beta/interactions/' + encodeURIComponent(d.id), { method: 'GET', headers: { 'x-goog-api-key': key } }, ms, model)).d || d;
        }
        if (d.status && /^(failed|cancelled|incomplete)$/i.test(String(d.status))) throw LessonError('transcribe_failed', Lx('vc.transcribe_status', { status: d.status }), { model: model });
        var out = parseTranscribeWords(d);
        if (!out.words.length) throw LessonError('no_timestamps', Lx('vc.no_timestamps'), { model: model });
        return { words: out.words, text: out.text, model: model, languageCodes: usedCodes, rawMetadata: { id: d.id || '', status: d.status || '' }, counter: counter };
      } catch (e) {
        last = e;
        if (!(e.kind === 'key_invalid' || e.kind === 'quota' || e.kind === 'forbidden' || e.kind === 'no_free_tier')) throw e;
      } finally {
        if (file && file.name) { try { fetchFn(GEMINI_ROOT + 'v1beta/' + file.name, { method: 'DELETE', headers: { 'x-goog-api-key': key } }).catch(function () {}); } catch (x) {} }
      }
    }
    throw last || LessonError('transcribe_failed', Lx('vc.transcribe_none'));
  }

  function transcribeModels() {
    var m = appModels(), list = [];
    try { list = m && m.pick ? m.pick('transcribe', 'newest') : []; } catch (e) { list = []; }
    return list && list.length ? list : [TRANSCRIBE_MODEL];
  }
  async function transcribeLessonAudio(blob, opts) {
    opts = opts || {};
    var list = (opts.model ? [opts.model] : []).concat(opts.model && !opts.fallbackModels ? [] : (opts.fallbackModels || transcribeModels())).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    if (!list.length) list = [TRANSCRIBE_MODEL];
    var last = null;
    for (var i = 0; i < list.length; i++) {
      try { return await transcribeOnce(blob, Object.assign({}, opts, { model: list[i] })); }
      catch (e) {
        last = e;
        if (e && e.kind === 'no_free_tier') { (opts.reportNoFree || reportNoFree)(list[i]); if (i < list.length - 1) continue; }
        throw e;
      }
    }
    throw last;
  }

  var CONTRACTIONS = { "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are', "he's": 'he is', "she's": 'she is', "it's": 'it is',
    "that's": 'that is', "there's": 'there is', "what's": 'what is', "where's": 'where is', "who's": 'who is', "how's": 'how is', "let's": 'let us',
    "i've": 'i have', "you've": 'you have', "we've": 'we have', "they've": 'they have', "i'll": 'i will', "you'll": 'you will', "we'll": 'we will',
    "they'll": 'they will', "he'll": 'he will', "she'll": 'she will', "it'll": 'it will', "i'd": 'i would', "you'd": 'you would', "we'd": 'we would',
    "they'd": 'they would', "he'd": 'he would', "she'd": 'she would', "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "can't": 'can not',
    "cannot": 'can not', "won't": 'will not', "wouldn't": 'would not', "shouldn't": 'should not', "couldn't": 'could not', "isn't": 'is not',
    "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not', "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not', "y'all": 'you all',
    "gonna": 'going to', "wanna": 'want to', "gotta": 'got to' };
  var NUMS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
  function alignTokens(text) {
    var out = [];
    String(text == null ? '' : text).normalize('NFC').toLowerCase().replace(/[’‘`´]/g, "'").replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]\p{M}*/gu, ' $& ').split(/[\s\-–—\/]+/).forEach(function (raw) {
      var w = raw.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, '').replace(/^'+|'+$/g, '');
      if (!w) return;
      if (CONTRACTIONS[w]) { CONTRACTIONS[w].split(' ').forEach(function (x) { out.push(x); }); return; }
      if (/^\d+$/.test(w) && parseInt(w, 10) <= 20) { out.push(NUMS[parseInt(w, 10)]); return; }
      w = w.replace(/'s$/, 's').replace(/[^\p{L}\p{N}]+/gu, '');
      if (w) out.push(w);
    });
    return out;
  }
  function foldTok(w) { return String(w).normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd'); }
  function editRatio(a, b) {
    if (a === b) return 1;
    var la = a.length, lb = b.length; if (!la || !lb) return 0;
    if (Math.abs(la - lb) > 2) return 0;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) { cur[0] = i; for (j = 1; j <= lb; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); var t = prev; prev = cur; cur = t; }
    return 1 - prev[lb] / Math.max(la, lb);
  }
  function tokScore(a, b) {
    if (a.t === b.t) return 3;
    if (a.f === b.f) return 2;
    if (a.f.length >= 3 && b.f.length >= 3 && editRatio(a.f, b.f) >= 0.75) return 1;
    return -2;
  }

  var ACT_FRAME_MS = 10, ACT_MIN_GAP_MS = 60;
  function parseWavPcm(bytes) {
    try {
      if (!bytes || bytes.length < 44 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WAVE') return null;
      var v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), pos = 12, fmt = null;
      while (pos + 8 <= bytes.length) {
        var id = ascii(bytes, pos, 4), size = v.getUint32(pos + 4, true);
        if (id === 'fmt ' && pos + 24 <= bytes.length) fmt = { format: v.getUint16(pos + 8, true), channels: v.getUint16(pos + 10, true) || 1, rate: v.getUint32(pos + 12, true), bits: v.getUint16(pos + 22, true) };
        if (id === 'data') return fmt ? { format: fmt.format, channels: fmt.channels, rate: fmt.rate, bits: fmt.bits, offset: pos + 8, length: Math.min(size, bytes.length - pos - 8) } : null;
        pos += 8 + size + (size % 2);
      }
    } catch (e) {}
    return null;
  }
  function audioActivity(bytes) {
    var w = parseWavPcm(bytes);
    if (!w || w.bits !== 16 || !(w.format === 1 || w.format === 65534) || !(w.rate > 0)) return null;
    var ch = w.channels, fs = Math.max(1, Math.round(w.rate * ACT_FRAME_MS / 1000)), frameBytes = fs * ch * 2;
    var nFrames = Math.floor(w.length / frameBytes);
    if (nFrames < 20) return null;
    var abs = bytes.byteOffset + w.offset, i16 = null, dv = null;
    if (abs % 2 === 0) i16 = new Int16Array(bytes.buffer, abs, nFrames * fs * ch); else dv = new DataView(bytes.buffer, abs, nFrames * frameBytes);
    var step = w.rate >= 16000 ? 2 : 1, db = new Float32Array(nFrames), f, s;
    for (f = 0; f < nFrames; f++) {
      var sum = 0, cnt = 0, base = f * fs;
      for (s = 0; s < fs; s += step) { var idx = (base + s) * ch, x = i16 ? i16[idx] : dv.getInt16(idx * 2, true); sum += x * x; cnt++; }
      db[f] = 10 * Math.log10(sum / Math.max(1, cnt) / 1073741824 + 1e-12);
    }
    var sorted = Array.prototype.slice.call(db).sort(function (a, b) { return a - b; });
    var floor = sorted[Math.floor(nFrames * 0.1)], peak = sorted[Math.min(nFrames - 1, Math.floor(nFrames * 0.97))];
    if (!(peak - floor >= 12)) return null;
    var thr = Math.max(floor + 10, peak - 38), speech = [], cur = null;
    for (f = 0; f < nFrames; f++) {
      if (!(db[f] > thr)) continue;
      var t0 = f * ACT_FRAME_MS;
      if (cur && t0 - cur.e < ACT_MIN_GAP_MS) cur.e = t0 + ACT_FRAME_MS; else { cur = { s: t0, e: t0 + ACT_FRAME_MS }; speech.push(cur); }
    }
    speech = speech.filter(function (x) { return x.e - x.s > 20; });
    if (!speech.length) return null;
    var r1 = function (v) { return Math.round(v * 10) / 10; };
    return { source: 'audio', frame_ms: ACT_FRAME_MS, duration_ms: nFrames * ACT_FRAME_MS, threshold_db: r1(thr), floor_db: r1(floor), peak_db: r1(peak), speech: speech };
  }
  function wordsActivity(words) {
    var speech = [], cur = null;
    (words || []).filter(function (w) { return w && w.start_ms >= 0 && w.end_ms >= w.start_ms; }).sort(function (a, b) { return a.start_ms - b.start_ms; }).forEach(function (w) {
      var s0 = w.start_ms, e0 = Math.max(w.end_ms, w.start_ms + 40);
      if (cur && s0 - cur.e < ACT_MIN_GAP_MS) cur.e = Math.max(cur.e, e0); else { cur = { s: s0, e: e0 }; speech.push(cur); }
    });
    return speech.length ? { source: 'words', speech: speech } : null;
  }
  async function audioActivityFromBlob(blob, bytes) {
    try {
      if (!bytes && blob && typeof blob.arrayBuffer === 'function') bytes = new Uint8Array(await blob.arrayBuffer());
      return bytes ? audioActivity(bytes) : null;
    } catch (e) { return null; }
  }

  function tokSyllables(tok, vi) {
    if (vi || foldTok(tok) !== tok) return 1;
    if (/^\d+$/.test(tok)) return Math.max(1, Math.round(tok.length * 1.5));
    var t = tok.replace(/[^a-z]/g, ''); if (!t) return 1;
    var n = (t.match(/[aeiouy]+/g) || []).length;
    if (n > 1 && /[^aeiouyl]e$/.test(t)) n--;
    return Math.max(1, n);
  }
  function nativeSyllables(tok) {
    var hangul = tok.match(/[\uAC00-\uD7A3]/g);
    if (hangul) return hangul.length;
    var vowels = foldTok(tok).match(/[aeiouyаеиоуыэюяієαεηιουω]+/g);
    return vowels ? vowels.length : Math.max(1, Math.ceil(tok.length / 2));
  }
  function isEnglishSegment(seg) { return !seg.language || /^en/i.test(seg.language); }
  function segShape(seg) {
    var en = isEnglishSegment(seg), vi = /^vi/i.test(seg.language || ''), syl = 0, txt = String(seg.text || '');
    alignTokens(txt).forEach(function (t) { syl += en || vi ? tokSyllables(t, vi && foldTok(t) !== t) : nativeSyllables(t); });
    var inner = txt.replace(/[.!?…。！？।؟]+["”')」』]*\s*$/, '');
    return { lang: en ? 'en' : 'vi', syl: Math.max(1, syl), stops: (inner.match(/[.!?…。！？।؟]+/g) || []).length, commas: (inner.match(/[,;:、，；：،]/g) || []).length };
  }
  var DEFAULT_MS_PER_SYL = { vi: 200, en: 260 };
  function expectedMs(shape, rates) { return shape.syl * rates[shape.lang] + shape.stops * 320 + shape.commas * 160; }
  function calibrateRates(segs, shapes, out) {
    var acc = { vi: { ms: 0, syl: 0, n: 0 }, en: { ms: 0, syl: 0, n: 0 } };
    out.forEach(function (o, k) {
      if (o.timing_status !== 'matched' || o.raw_start_ms == null) return;
      var sh = shapes[k], a = acc[sh.lang], d = o.raw_end_ms - o.raw_start_ms - sh.stops * 320 - sh.commas * 160;
      if (d > 0) { a.ms += d; a.syl += sh.syl; a.n++; }
    });
    var rates = { vi: DEFAULT_MS_PER_SYL.vi, en: DEFAULT_MS_PER_SYL.en };
    ['vi', 'en'].forEach(function (l) { var a = acc[l]; if (a.n >= 2 && a.syl >= 15) rates[l] = Math.min(600, Math.max(90, a.ms / a.syl)); });
    if (rates.vi !== DEFAULT_MS_PER_SYL.vi && rates.en === DEFAULT_MS_PER_SYL.en && !(acc.en.n >= 2 && acc.en.syl >= 15)) rates.en = DEFAULT_MS_PER_SYL.en * rates.vi / DEFAULT_MS_PER_SYL.vi;
    if (rates.en !== DEFAULT_MS_PER_SYL.en && !(acc.vi.n >= 2 && acc.vi.syl >= 15)) rates.vi = DEFAULT_MS_PER_SYL.vi * rates.en / DEFAULT_MS_PER_SYL.en;
    return rates;
  }

  function runWindow(k, a, b, act, opts) {
    var sp = [];
    act.speech.forEach(function (x) { if (x.e > a && x.s < b) sp.push({ s: Math.max(a, x.s), e: Math.min(b, x.e), cs: x.s < a, ce: x.e > b }); });
    if (sp.length > 1 && opts.leftAnchor && sp[0].cs && sp[0].e - a <= 700 && sp[1].s - sp[0].e >= 200) sp.shift();
    if (sp.length > 1 && opts.rightAnchor && sp[sp.length - 1].ce && b - sp[sp.length - 1].s <= 700 && sp[sp.length - 1].s - sp[sp.length - 2].e >= 200) sp.pop();
    var speechMs = sp.reduce(function (n, x) { return n + x.e - x.s; }, 0);
    if (!sp.length || speechMs < 150 * k) return { ok: false, reason: 'no_speech' };
    var gaps = [];
    for (var j = 0; j + 1 < sp.length; j++) { var g = { s: sp[j].e, e: sp[j + 1].s }; g.len = g.e - g.s; g.m = (g.s + g.e) / 2; gaps.push(g); }
    if (gaps.length > 400) gaps = gaps.slice().sort(function (x, y) { return y.len - x.len; }).slice(0, 400).sort(function (x, y) { return x.s - y.s; });
    return { ok: true, A: sp[0].s, B: sp[sp.length - 1].e, total: sp[sp.length - 1].e - sp[0].s, gaps: gaps, edge: !(opts.leftAnchor && opts.rightAnchor) };
  }
  function runPause(gaps, n) {
    if (n <= 0 || !gaps.length) return 0;
    var top = gaps.map(function (x) { return x.len; }).sort(function (x, y) { return y - x; }).slice(0, n);
    return Math.min(1500, Math.max(150, top.reduce(function (t, x) { return t + x; }, 0) / top.length));
  }
  function sumOf(a) { return a.reduce(function (t, x) { return t + x; }, 0); }
  function runShares(est, total, pauseMs) {
    var k = est.length, sh = est.map(function (e, i) { return e + pauseMs * (k === 1 ? 0 : (i === 0 || i === k - 1) ? 0.5 : 1); }), t = sumOf(sh);
    return sh.map(function (x) { return x * total / t; });
  }
  var SPLIT_LAMBDA = 4, SPLIT_MIN_SEG = 200;
  function dpSplit(share, A, B, gaps) {
    var k = share.length, P = gaps.length, INF = Infinity, j, p, q;
    var segCost = function (i, x, y) { var d = y - x; if (d < SPLIT_MIN_SEG) return INF; var l = Math.log(d / share[i]); return SPLIT_LAMBDA * l * l; };
    var reward = function (gp) { return Math.log(1 + gp.len / 80); };
    if (k === 1) { var c1 = segCost(0, A, B); return c1 === INF ? null : { cost: c1, chosen: [], durCost: c1 }; }
    if (P < k - 1) return null;
    var f = [], bk = [];
    f[0] = new Float64Array(P); bk[0] = new Int32Array(P).fill(-1);
    for (p = 0; p < P; p++) f[0][p] = segCost(0, A, gaps[p].m) - reward(gaps[p]);
    for (j = 1; j < k - 1; j++) {
      f[j] = new Float64Array(P).fill(INF); bk[j] = new Int32Array(P).fill(-1);
      for (p = j; p < P; p++) {
        var best = INF, arg = -1;
        for (q = j - 1; q < p; q++) { if (f[j - 1][q] === INF) continue; var c = f[j - 1][q] + segCost(j, gaps[q].m, gaps[p].m); if (c < best) { best = c; arg = q; } }
        if (arg >= 0) { f[j][p] = best - reward(gaps[p]); bk[j][p] = arg; }
      }
    }
    var bestEnd = INF, argEnd = -1;
    for (p = 0; p < P; p++) { if (f[k - 2][p] === INF) continue; var ce = f[k - 2][p] + segCost(k - 1, gaps[p].m, B); if (ce < bestEnd) { bestEnd = ce; argEnd = p; } }
    if (argEnd < 0) return null;
    var chosen = [];
    for (j = k - 2; j >= 0; j--) { chosen[j] = argEnd; argEnd = bk[j][argEnd]; }
    var durCost = 0, prevM = A;
    for (j = 0; j < k; j++) { var nextM = j < k - 1 ? gaps[chosen[j]].m : B; durCost += segCost(j, prevM, nextM); prevM = nextM; }
    return { cost: bestEnd, chosen: chosen, durCost: durCost };
  }
  var SPLIT_TEMPO_W = 6, SPLIT_MISSING_PENALTY = 1, SPLIT_WEAK_W = 2;
  function splitRun(est, win, tempo) {
    var k = est.length, W = sumOf(est), gaps = win.gaps, A = win.A, B = win.B, total = win.total;
    var pauseK = runPause(gaps, k - 1), ratio = total / (W + (k - 1) * (pauseK || 450));
    var lo = win.edge ? 0.6 : 0.45, hi = win.edge ? 2.0 : 2.5, r2 = function (v) { return Math.round(v * 100) / 100; };
    if (!(ratio >= lo && ratio <= hi)) return { ok: false, reason: 'window_mismatch', ratio: r2(ratio) };
    if (k > 1 && gaps.length < k - 1) return { ok: false, reason: 'not_enough_pauses' };
    if (win.edge && k > 1 && gaps.filter(function (x) { return x.len >= 250; }).length < Math.ceil((k - 1) * 0.6)) return { ok: false, reason: 'edge_unclear' };
    var share = runShares(est, total, pauseK), full = dpSplit(share, A, B, gaps);
    if (!full) return { ok: false, reason: 'no_split' };
    var tdev = function (r) { var l = Math.log(r / tempo); return SPLIT_TEMPO_W * l * l; };
    if (k >= 2 && k <= 12 && tempo > 0) {
      var refR = Math.log(1 + pauseK / 80), weak = function (sol) { return sol.chosen.reduce(function (t, gi) { return t + Math.max(0, refR - Math.log(1 + gaps[gi].len / 80)); }, 0); };
      var costFull = full.durCost + tdev(ratio) + SPLIT_WEAK_W * weak(full), pauseM = runPause(gaps, k - 2);
      for (var m = 0; m < k; m++) {
        var estM = est.filter(function (x, i) { return i !== m; }), rM = total / (sumOf(estM) + (k - 2) * (pauseM || 450));
        var alt = dpSplit(runShares(estM, total, pauseM), A, B, gaps);
        if (alt && alt.durCost + tdev(rM) + SPLIT_WEAK_W * weak(alt) + SPLIT_MISSING_PENALTY < costFull) return { ok: false, reason: 'possible_missing_line', ratio: r2(ratio), index: m };
      }
    }
    var parts = [];
    for (var i = 0; i < k; i++) {
      var gl = i > 0 ? gaps[full.chosen[i - 1]] : null, gr = i < k - 1 ? gaps[full.chosen[i]] : null;
      var s0 = gl ? gl.e : A, e0 = gr ? gr.s : B, span = (gr ? gr.m : B) - (gl ? gl.m : A), r = span / share[i];
      var strongL = !gl || gl.len >= 200, strongR = !gr || gr.len >= 200;
      var conf = Math.max(0.1, Math.min(0.9, 0.45 + (strongL ? 0.2 : 0) + (strongR ? 0.2 : 0) - 0.25 * Math.min(1, Math.abs(Math.log(r)))));
      parts.push({ s: s0, e: e0, ok: r >= 0.3 && r <= 3.5 && e0 - s0 >= 120, conf: r2(conf) });
    }
    return { ok: true, parts: parts, ratio: r2(ratio) };
  }

  function alignLessonTimeline(scriptSegments, words, durationMs, opts) {
    opts = opts || {};
    var segs = (scriptSegments || []).slice().sort(function (a, b) { return (a.sequence || 0) - (b.sequence || 0); });
    var S = [], T = [];
    segs.forEach(function (sg, si) { alignTokens(sg.text).forEach(function (t) { S.push({ t: t, f: foldTok(t), seg: si }); }); });
    (words || []).forEach(function (w, wi) {
      if (!(w && w.end_ms >= w.start_ms && w.start_ms >= 0)) return;
      alignTokens(w.word).forEach(function (t) { T.push({ t: t, f: foldTok(t), w: wi, s: w.start_ms, e: w.end_ms }); });
    });
    var maxWordEnd = T.reduce(function (m, x) { return Math.max(m, x.e); }, 0);
    var dur = durationMs > 0 ? durationMs : maxWordEnd;
    var summary = { segments: segs.length, matched: 0, estimated: 0, low_confidence: 0, unmatched: 0, playable: 0, script_tokens: S.length, transcript_tokens: T.length, duration_ms: dur, duration_source: durationMs > 0 ? 'audio' : 'words' };
    var out = segs.map(function (sg) { return { id: sg.id, type: sg.type, start_ms: null, end_ms: null, timing_status: 'unmatched', alignment_confidence: 0 }; });
    var N = S.length, M = T.length;
    if (!N || !M || N * M > 12000000) {
      summary.unmatched = segs.length; summary.reason = !M ? 'no_words' : !N ? 'no_script' : 'too_large';
      return { segments: out, summary: summary, status: 'failed' };
    }
    var GAP = -1, W = M + 1, H = new Float32Array((N + 1) * W), B = new Uint8Array((N + 1) * W), i, j;
    for (i = 1; i <= N; i++) { H[i * W] = i * GAP; B[i * W] = 1; }
    for (j = 1; j <= M; j++) { H[j] = j * GAP; B[j] = 2; }
    for (i = 1; i <= N; i++) {
      var si = S[i - 1];
      for (j = 1; j <= M; j++) {
        var dg = H[(i - 1) * W + j - 1] + tokScore(si, T[j - 1]), up = H[(i - 1) * W + j] + GAP, lf = H[i * W + j - 1] + GAP;
        if (dg >= up && dg >= lf) { H[i * W + j] = dg; B[i * W + j] = 0; } else if (up >= lf) { H[i * W + j] = up; B[i * W + j] = 1; } else { H[i * W + j] = lf; B[i * W + j] = 2; }
      }
    }
    var pairOf = new Int32Array(N).fill(-1), good = new Uint8Array(N);
    i = N; j = M;
    while (i > 0 && j > 0) {
      var b = B[i * W + j];
      if (b === 0) { pairOf[i - 1] = j - 1; if (tokScore(S[i - 1], T[j - 1]) > 0) good[i - 1] = 1; i--; j--; }
      else if (b === 1) i--; else j--;
    }
    var segFirst = segs.map(function () { return -1; }), segLast = segs.map(function () { return -1; });
    for (i = 0; i < N; i++) { if (segFirst[S[i].seg] < 0) segFirst[S[i].seg] = i; segLast[S[i].seg] = i; }
    var goodIdx = function (k) { var r = []; if (segFirst[k] < 0) return r; for (var x = segFirst[k]; x <= segLast[k]; x++) if (good[x]) r.push(x); return r; };
    var sameTok = function (a, c) { return a.t === c.t || a.f === c.f; };
    var reclaim = function (y, x, trailing) {
      var gy = goodIdx(y), gx = goodIdx(x); if (!gy.length || !gx.length) return;
      var miss = [], z;
      if (trailing) { for (z = gy[gy.length - 1] + 1; z <= segLast[y]; z++) miss.push(z); }
      else { for (z = segFirst[y]; z < gy[0]; z++) miss.push(z); }
      var m = Math.min(miss.length, gx.length); if (!m) return;
      var take = trailing ? gx.slice(0, m) : gx.slice(gx.length - m), ys = trailing ? miss.slice(0, m) : miss.slice(miss.length - m);
      for (z = 0; z < m; z++) if (!sameTok(S[ys[z]], S[take[z]])) return;
      var edgeT = T[pairOf[trailing ? gy[gy.length - 1] : gy[0]]], nearT = T[pairOf[trailing ? take[0] : take[m - 1]]];
      if (trailing ? !(nearT.s >= edgeT.e - 50 && nearT.s - edgeT.e <= 700) : !(nearT.e <= edgeT.s + 50 && edgeT.s - nearT.e <= 700)) return;
      for (z = 0; z < m; z++) { pairOf[ys[z]] = pairOf[take[z]]; good[ys[z]] = 1; pairOf[take[z]] = -1; good[take[z]] = 0; }
    };
    for (var ky = 0; ky + 1 < segs.length; ky++) { reclaim(ky, ky + 1, true); reclaim(ky + 1, ky, false); }
    var segTok = segs.map(function () { return { n: 0, list: [] }; });
    for (i = 0; i < N; i++) { segTok[S[i].seg].n++; if (good[i]) segTok[S[i].seg].list.push(i); }
    var CLUSTER_GAP_MS = 2000, NEAR_MS = 700;
    segTok.forEach(function (st) {
      st.m = 0; st.s = Infinity; st.e = -Infinity;
      if (!st.list.length) return;
      var clusters = [], cur = null;
      st.list.forEach(function (ti) {
        var tw = T[pairOf[ti]];
        if (cur && tw.s - cur.e <= CLUSTER_GAP_MS) { cur.toks.push(ti); cur.e = Math.max(cur.e, tw.e); cur.s = Math.min(cur.s, tw.s); }
        else { cur = { toks: [ti], s: tw.s, e: tw.e }; clusters.push(cur); }
      });
      var bestC = clusters.reduce(function (x, y) { return y.toks.length > x.toks.length ? y : x; });
      st.m = bestC.toks.length; st.s = bestC.s; st.e = bestC.e; st.split = clusters.length > 1;
      var first = bestC.toks[0], last = bestC.toks[bestC.toks.length - 1], tw;
      if (first > 0 && S[first - 1].seg === S[first].seg && !good[first - 1] && pairOf[first - 1] >= 0) { tw = T[pairOf[first - 1]]; if (tw.s < st.s && st.s - tw.e <= NEAR_MS) st.s = tw.s; }
      if (last + 1 < N && S[last + 1].seg === S[last].seg && !good[last + 1] && pairOf[last + 1] >= 0) { tw = T[pairOf[last + 1]]; if (tw.e > st.e && tw.s - st.e <= NEAR_MS) st.e = tw.e; }
    });
    var minConf = opts.minConfidence || 0.5, lowConf = opts.lowConfidence || 0.25;
    segTok.forEach(function (st, k) {
      var o = out[k]; if (!st.n) return;
      var conf = st.m / st.n;
      o.alignment_confidence = Math.round(conf * 100) / 100;
      if (st.m === 0 || conf < lowConf || !(st.e > st.s)) return;
      o.raw_start_ms = st.s; o.raw_end_ms = st.e;
      o.timing_status = conf >= minConf ? 'matched' : 'low_confidence';
      o.timing_method = 'words';
    });
    var prevEnd = 0;
    out.forEach(function (o) {
      if (o.raw_start_ms == null) return;
      if (o.raw_start_ms < prevEnd) {
        if (prevEnd - o.raw_start_ms <= 300 && o.raw_end_ms > prevEnd) o.raw_start_ms = prevEnd;
        else { o.timing_status = 'low_confidence'; o.overlap = true; }
      }
      if (o.timing_status === 'matched') prevEnd = Math.max(prevEnd, o.raw_end_ms);
    });
    var act = opts.activity && opts.activity.speech && opts.activity.speech.length ? opts.activity : null;
    var anchors = out.filter(function (o) { return o.timing_status === 'matched'; });
    if (act && act.source === 'audio') {
      var inside = function (t) { var sp = act.speech, lo = 0, hi = sp.length - 1; while (lo <= hi) { var mid = (lo + hi) >> 1; if (sp[mid].e <= t) lo = mid + 1; else if (sp[mid].s >= t) hi = mid - 1; else return sp[mid]; } return null; };
      anchors.forEach(function (o, k) {
        var pv = anchors[k - 1], nx = anchors[k + 1], I = inside(o.raw_start_ms), J = inside(o.raw_end_ms);
        if (I && o.raw_start_ms - I.s <= 350 && (!pv || I.s >= pv.raw_end_ms)) o.raw_start_ms = I.s;
        if (J && J.e - o.raw_end_ms <= 350 && (!nx || J.e <= nx.raw_start_ms) && J.e <= dur) o.raw_end_ms = J.e;
      });
    }
    var fillAct = act || (opts.useWordGaps === false ? null : wordsActivity(words));
    var gapInfo = { source: fillAct ? fillAct.source : 'none', runs: 0, filled_runs: 0, failed: [] };
    if (fillAct && anchors.length) {
      var shapes = segs.map(segShape), rates = calibrateRates(segs, shapes, out);
      gapInfo.ms_per_syllable = { vi: Math.round(rates.vi), en: Math.round(rates.en) };
      var runsL = [], k0 = 0, kk;
      while (k0 < out.length) {
        if (out[k0].timing_status === 'matched') { k0++; continue; }
        var k1 = k0; while (k1 + 1 < out.length && out[k1 + 1].timing_status !== 'matched') k1++;
        var left = k0 > 0 ? out[k0 - 1] : null, right = k1 + 1 < out.length ? out[k1 + 1] : null;
        var wa = left ? left.raw_end_ms : 0, wb = right ? right.raw_start_ms : dur, est = [];
        for (kk = k0; kk <= k1; kk++) est.push(expectedMs(shapes[kk], rates));
        var win = wb - wa >= 200 ? runWindow(k1 - k0 + 1, wa, wb, fillAct, { leftAnchor: !!left, rightAnchor: !!right }) : { ok: false, reason: 'no_window' };
        runsL.push({ k0: k0, k1: k1, est: est, win: win });
        k0 = k1 + 1;
      }
      var tr0 = runsL.filter(function (r) { return r.win.ok && r.est.length >= 2; }).map(function (r) { return r.win.total / (sumOf(r.est) + (r.est.length - 1) * (runPause(r.win.gaps, r.est.length - 1) || 450)); }).sort(function (x, y) { return x - y; });
      var tempo = tr0.length ? tr0[Math.floor((tr0.length - 1) / 2)] : 0;
      gapInfo.tempo = Math.round(tempo * 100) / 100;
      runsL.forEach(function (rn) {
        gapInfo.runs++;
        var res = rn.win.ok ? splitRun(rn.est, rn.win, tempo) : rn.win;
        if (!res.ok) { if (gapInfo.failed.length < 12) gapInfo.failed.push({ from: out[rn.k0].id, to: out[rn.k1].id, reason: res.reason, ratio: res.ratio }); return; }
        gapInfo.filled_runs++;
        for (var x = rn.k0; x <= rn.k1; x++) {
          var pt = res.parts[x - rn.k0], o2 = out[x];
          if (!pt.ok) { if (gapInfo.failed.length < 12) gapInfo.failed.push({ id: o2.id, reason: 'duration_off' }); continue; }
          o2.raw_start_ms = pt.s; o2.raw_end_ms = pt.e; o2.timing_status = 'estimated'; o2.overlap = undefined;
          o2.timing_method = fillAct.source === 'audio' ? 'gap_fill_audio' : 'gap_fill_words';
          o2.alignment_confidence = pt.conf;
        }
      });
    }
    summary.gap_fill = gapInfo;
    var timed = out.filter(function (o) { return o.raw_start_ms != null; });
    timed.forEach(function (o, k) {
      var prev = timed[k - 1], next = timed[k + 1];
      var lo = prev ? Math.max(prev.raw_end_ms, o.raw_start_ms - 120) : Math.max(0, o.raw_start_ms - 120);
      var hi = next ? Math.min(next.raw_start_ms, o.raw_end_ms + 180) : Math.min(dur, o.raw_end_ms + 180);
      o.start_ms = Math.max(0, Math.min(o.raw_start_ms, lo));
      o.end_ms = Math.min(dur, Math.max(o.raw_end_ms, hi));
      if (o.start_ms > o.raw_start_ms) o.start_ms = o.raw_start_ms;
      if (!(o.start_ms >= 0 && o.start_ms < o.end_ms && o.end_ms <= dur)) { o.start_ms = null; o.end_ms = null; o.timing_status = 'unmatched'; }
    });
    var byLang = {};
    out.forEach(function (o, k) {
      delete o.raw_start_ms; delete o.raw_end_ms; if (o.overlap === undefined) delete o.overlap;
      if (o.timing_status === 'unmatched') { o.start_ms = null; o.end_ms = null; delete o.timing_method; }
      summary[o.timing_status]++;
      var lang = segs[k].language || 'unknown', bl = byLang[lang] || (byLang[lang] = { segments: 0, playable: 0 });
      bl.segments++; if (o.timing_status === 'matched' || o.timing_status === 'estimated') bl.playable++;
    });
    summary.playable = summary.matched + summary.estimated;
    summary.by_language = byLang;
    var status = summary.playable === segs.length ? 'ok' : summary.playable > 0 ? 'partial' : 'failed';
    return { segments: out, summary: summary, status: status };
  }
  function segmentPlayable(seg, durationMs) {
    return !!seg && (seg.timing_status === 'matched' || seg.timing_status === 'estimated') && seg.start_ms >= 0 && seg.end_ms > seg.start_ms && (!(durationMs > 0) || seg.end_ms <= durationMs);
  }

  var ENGLISH_PASS_GAP_MS = 800;
  function englishRetryWindows(scriptSegments, alignedSegments, durationMs) {
    var segs = (scriptSegments || []).slice().sort(function (a, b) { return (a.sequence || 0) - (b.sequence || 0); });
    var byId = {}; (alignedSegments || []).forEach(function (o) { if (o && o.id) byId[o.id] = o; });
    var res = segs.map(function (sg) { return byId[sg.id] || { timing_status: 'unmatched' }; }), wins = [], k0 = 0;
    while (k0 < segs.length) {
      if (res[k0].timing_status === 'matched') { k0++; continue; }
      var k1 = k0, hasEn = false;
      while (k1 + 1 < segs.length && res[k1 + 1].timing_status !== 'matched') k1++;
      for (var k = k0; k <= k1; k++) if (isEnglishSegment(segs[k])) hasEn = true;
      var a = k0 > 0 ? res[k0 - 1].end_ms : 0, b = k1 + 1 < segs.length ? res[k1 + 1].start_ms : durationMs;
      if (hasEn && a >= 0 && b - a >= 400) wins.push({ a: Math.round(a), b: Math.round(b), from: segs[k0].id, to: segs[k1].id });
      k0 = k1 + 1;
    }
    return wins;
  }
  function buildSliceWav(bytes, windows) {
    var w = parseWavPcm(bytes);
    if (!w || w.bits !== 16 || !(w.format === 1 || w.format === 65534) || !windows || !windows.length) return null;
    var block = w.channels * 2, frames = Math.floor(w.length / block), chunks = [], map = [], off = 0;
    var gap = new Uint8Array(Math.round(w.rate * ENGLISH_PASS_GAP_MS / 1000) * block);
    windows.forEach(function (win) {
      var f0 = Math.max(0, Math.min(frames, Math.floor(win.a * w.rate / 1000))), f1 = Math.max(f0, Math.min(frames, Math.ceil(win.b * w.rate / 1000)));
      if (f1 - f0 < w.rate * 0.2) return;
      if (chunks.length) { chunks.push(gap); off += ENGLISH_PASS_GAP_MS; }
      var len = (f1 - f0) / w.rate * 1000;
      chunks.push(bytes.subarray(w.offset + f0 * block, w.offset + f1 * block));
      map.push({ a: f0 / w.rate * 1000, b: f1 / w.rate * 1000, off: off, len: len });
      off += len;
    });
    if (!map.length) return null;
    return { bytes: pcmToWav(chunks, w.rate, w.channels), map: map, duration_ms: Math.round(off) };
  }
  function mapSliceWords(words, map) {
    var out = [];
    (words || []).forEach(function (wd) {
      var mid = (wd.start_ms + wd.end_ms) / 2, m = null;
      for (var i = 0; i < map.length; i++) if (mid >= map[i].off && mid <= map[i].off + map[i].len) { m = map[i]; break; }
      if (!m) return;
      var s0 = Math.max(m.a, Math.min(m.b, m.a + wd.start_ms - m.off)), e0 = Math.max(s0, Math.min(m.b, m.a + wd.end_ms - m.off));
      out.push({ word: wd.word, start_ms: Math.round(s0), end_ms: Math.round(e0), speaker: wd.speaker || '' });
    });
    return out;
  }

  function measureBlobDuration(blob) {
    return new Promise(function (resolve) {
      try {
        if (typeof document === 'undefined' || !blob || typeof URL === 'undefined') { resolve(0); return; }
        var a = document.createElement('audio'), url = URL.createObjectURL(blob), done = false;
        var fin = function (v) { if (done) return; done = true; try { URL.revokeObjectURL(url); } catch (e) {} resolve(v > 0 && isFinite(v) ? Math.round(v * 1000) : 0); };
        a.preload = 'metadata'; a.onloadedmetadata = function () { fin(a.duration); }; a.onerror = function () { fin(0); };
        setTimeout(function () { fin(0); }, 10000); a.src = url;
      } catch (e) { resolve(0); }
    });
  }
  function linePitch(pcm, channels, rate, fromMs, toMs) {
    var step = Math.max(1, Math.round(rate / 8000)), r = rate / step;
    var from = Math.floor(fromMs * rate / 1000), to = Math.min(Math.floor(pcm.length / channels), Math.floor(toMs * rate / 1000));
    var n = Math.floor((to - from) / step), size = Math.round(r * 0.04), minLag = Math.floor(r / 400), maxLag = Math.ceil(r / 65), need = size + maxLag + 1;
    if (n < need) return 0;
    var y = new Float32Array(n), i, j, t;
    for (i = 0; i < n; i++) { var sum = 0; for (j = 0; j < step; j++) sum += pcm[(from + i * step + j) * channels]; y[i] = sum / step / 32768; }
    var hop = Math.max(Math.round(r * 0.02), Math.ceil((n - need) / PITCH_MAX_FRAMES)), frames = [];
    for (i = 0; i + need <= n; i += hop) { var e = 0; for (j = 0; j < size; j++) e += y[i + j] * y[i + j]; frames.push({ at: i, rms: Math.sqrt(e / size) }); }
    var loud = frames.map(function (x) { return x.rms; }).sort(function (a, b) { return a - b; })[Math.floor(frames.length * 0.9)];
    var d = new Float32Array(maxLag + 2), found = [];
    frames.forEach(function (fr) {
      if (fr.rms < Math.max(0.005, loud * 0.2)) return;
      var total = 0;
      for (t = 1; t <= maxLag + 1; t++) {
        var q = 0;
        for (j = 0; j < size; j++) { var v = y[fr.at + j] - y[fr.at + j + t]; q += v * v; }
        total += q; d[t] = total ? q * t / total : 1;
      }
      for (t = minLag; t <= maxLag; t++) {
        if (d[t] >= 0.15) continue;
        while (t < maxLag && d[t + 1] < d[t]) t++;
        var bend = d[t - 1] - 2 * d[t] + d[t + 1];
        found.push(r / (t + (bend ? 0.5 * (d[t - 1] - d[t + 1]) / bend : 0)));
        break;
      }
    });
    return found.length >= PITCH_MIN_FRAMES ? middle(found) : 0;
  }
  function middle(list) {
    var s = list.slice().sort(function (a, b) { return a - b; }), n = s.length;
    return n % 2 ? s[(n - 1) / 2] : Math.sqrt(s[n / 2 - 1] * s[n / 2]);
  }
  function fftInPlace(re, im) {
    var n = re.length, i, j, b, len, k, t;
    for (i = 1, j = 0; i < n; i++) {
      for (b = n >> 1; j & b; b >>= 1) j ^= b;
      j ^= b;
      if (i < j) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (len = 2; len <= n; len <<= 1) {
      var ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
      for (i = 0; i < n; i += len) {
        var cr = 1, ci = 0;
        for (k = 0; k < half; k++) {
          var h = i + k + half, vr = re[h] * cr - im[h] * ci, vi = re[h] * ci + im[h] * cr;
          re[h] = re[i + k] - vr; im[h] = im[i + k] - vi; re[i + k] += vr; im[i + k] += vi;
          t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }
  function voiceFrames(pcm, channels, rate, fromMs, toMs) {
    var N = 512, BANDS = 24, COEFS = 12, hop = Math.round(rate / 100), out = [], i, b, c;
    var from = Math.max(0, Math.floor(fromMs * rate / 1000)), to = Math.min(Math.floor(pcm.length / channels), Math.floor(toMs * rate / 1000));
    if (to - from < N * 4) return out;
    var mel = function (f) { return 1127 * Math.log(1 + f / 700); }, lo = mel(100), hi = mel(Math.min(7000, rate / 2 - 100)), edges = [];
    for (b = 0; b < BANDS + 2; b++) edges.push(700 * (Math.exp((lo + (hi - lo) * b / (BANDS + 1)) / 1127) - 1) * N / rate);
    var win = new Float32Array(N), re = new Float32Array(N), im = new Float32Array(N), band = new Float32Array(BANDS), starts = [], energy = [];
    for (i = 0; i < N; i++) win[i] = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (N - 1));
    for (var at = from; at + N <= to; at += hop) { var e = 0; for (i = 0; i < N; i++) { var v = pcm[(at + i) * channels]; e += v * v; } starts.push(at); energy.push(e); }
    var floor = energy.slice().sort(function (x, y) { return x - y; })[Math.floor(energy.length * 0.9)] * 0.05;
    starts.forEach(function (at, k) {
      if (!(energy[k] > floor)) return;
      for (i = 0; i < N; i++) { re[i] = pcm[(at + i) * channels] / 32768 * win[i]; im[i] = 0; }
      fftInPlace(re, im);
      for (b = 0; b < BANDS; b++) {
        var sum = 1e-10, l = edges[b], m = edges[b + 1], r = edges[b + 2];
        for (i = Math.ceil(l); i <= Math.floor(r); i++) { var w = i <= m ? (i - l) / (m - l) : (r - i) / (r - m); if (w > 0) sum += w * (re[i] * re[i] + im[i] * im[i]); }
        band[b] = Math.log(sum);
      }
      var f = new Float32Array(COEFS);
      for (c = 1; c <= COEFS; c++) { var s = 0; for (b = 0; b < BANDS; b++) s += band[b] * Math.cos(Math.PI * c * (b + 0.5) / BANDS); f[c - 1] = s; }
      out.push(f);
    });
    return out;
  }
  function voiceModel(lines) {
    var n = 0, dim = 12, mu = new Float64Array(dim), va = new Float64Array(dim), d;
    lines.forEach(function (x) { x.frames.forEach(function (f) { n++; for (d = 0; d < dim; d++) mu[d] += f[d]; }); });
    for (d = 0; d < dim; d++) mu[d] /= n || 1;
    lines.forEach(function (x) { x.frames.forEach(function (f) { for (d = 0; d < dim; d++) va[d] += (f[d] - mu[d]) * (f[d] - mu[d]); }); });
    for (d = 0; d < dim; d++) va[d] = va[d] / (n || 1) + 1e-3;
    return { mu: mu, va: va };
  }
  function voiceScore(own, other, frames) {
    var total = 0;
    frames.forEach(function (f) { for (var d = 0; d < f.length; d++) total += 0.5 * ((f[d] - own.mu[d]) * (f[d] - own.mu[d]) / own.va[d] + Math.log(own.va[d]) - (f[d] - other.mu[d]) * (f[d] - other.mu[d]) / other.va[d] - Math.log(other.va[d])); });
    return frames.length ? total / frames.length : 0;
  }
  function wrongVoiceLines(lines) {
    var other = function (g) { return g === 'male' ? 'female' : 'male'; };
    var group = { male: lines.filter(function (x) { return x.gender === 'male'; }), female: lines.filter(function (x) { return x.gender === 'female'; }) };
    if (group.male.length < VOICE_MIN_LINES || group.female.length < VOICE_MIN_LINES) return [];
    var pitchOf = function (list) { var p = list.filter(function (x) { return x.pitch; }).map(function (x) { return x.pitch; }); return p.length ? middle(p) : 0; };
    var m = pitchOf(group.male), f = pitchOf(group.female);
    if (m && f && m >= f * VOICE_SWAP_RATIO) return lines;
    var scored = lines.map(function (x) {
      var rest = group[x.gender].filter(function (y) { return y !== x; }), alt = group[other(x.gender)];
      var own = pitchOf(rest), oth = pitchOf(alt), gap = Math.abs(Math.log(own / oth));
      var near = x.pitch && own && oth && gap ? (Math.abs(Math.log(x.pitch / own)) - Math.abs(Math.log(x.pitch / oth))) / gap : 0;
      return { line: x, score: voiceScore(voiceModel(rest), voiceModel(alt), x.frames), near: near };
    });
    var same = middle(scored.map(function (x) { return Math.exp(x.score); }));
    if (Math.log(same) > VOICE_SAME_SCORE && m && f && Math.max(m, f) < Math.min(m, f) * 1.1) {
      var both = middle([m, f]);
      return both >= 175 ? group.male : both <= 130 ? group.female : [];
    }
    return scored.filter(function (x) { return x.score > VOICE_WRONG_SCORE && x.near > VOICE_WRONG_PITCH; }).map(function (x) { return x.line; });
  }
  async function checkLessonVoices(lesson, rec) {
    if (!rec || !rec.audioBlob || characterRegistry(lesson).errors.length) return [];
    var lines = buildLessonAudioScript(lesson).segments.filter(function (x) { return x.type === 'dialogue_line' && x.gender; });
    var used = {}, times = {};
    (rec.audioScript || []).forEach(function (x) { used[x.id] = x.gender; });
    var declared = lines.filter(function (x) { return used[x.id] && used[x.id] !== x.gender; });
    if (declared.length) return declared.map(function (x) { return x.id; });
    if (rec.ttsMode === 'single' || rec.ttsVoiceSplit === 'ok') return [];
    ((rec.audioTimeline && rec.audioTimeline.segments) || []).forEach(function (x) { if (x.timing_status === 'matched') times[x.id] = x; });
    if (!lines.some(function (x) { return times[x.id]; })) return [];
    var bytes = new Uint8Array(await rec.audioBlob.arrayBuffer()), wav = parseWavPcm(bytes);
    if (!wav || wav.bits !== 16) return [];
    var pcm = new Int16Array(bytes.slice(wav.offset, wav.offset + wav.length - wav.length % 2).buffer);
    var heard = [];
    for (var i = 0; i < lines.length; i++) {
      var at = times[lines[i].id];
      if (!at) continue;
      var s = at.raw_start_ms != null ? at.raw_start_ms : at.start_ms, e = at.raw_end_ms != null ? at.raw_end_ms : at.end_ms, cut = (e - s) / 4;
      if (!(e - s - 2 * cut >= VOICE_MIN_MS)) continue;
      await new Promise(function (done) { setTimeout(done, 0); });
      var frames = voiceFrames(pcm, wav.channels, wav.rate, s + cut, e - cut);
      if (frames.length < VOICE_MIN_FRAMES) continue;
      heard.push({ id: lines[i].id, gender: lines[i].gender, frames: frames, pitch: linePitch(pcm, wav.channels, wav.rate, s + cut, e - cut) });
    }
    return wrongVoiceLines(heard).map(function (x) { return x.id; });
  }

  function wavDurationMs(bytes) {
    try {
      if (!bytes || bytes.length < 44 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WAVE') return 0;
      var v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), pos = 12, byteRate = 0;
      while (pos + 8 <= bytes.length) {
        var id = ascii(bytes, pos, 4), size = v.getUint32(pos + 4, true);
        if (id === 'fmt ') byteRate = v.getUint32(pos + 16, true);
        if (id === 'data') return byteRate ? Math.round(Math.min(size, bytes.length - pos - 8) / byteRate * 1000) : 0;
        pos += 8 + size + (size % 2);
      }
    } catch (e) {}
    return 0;
  }

  function audioLog(deps, msg) { try { if (deps.log) deps.log('[audio] ' + redact(msg)); } catch (e) {} }

  async function makeLessonAudio(deps, jobId, lesson, gemini, opts) {
    opts = opts || {};
    var ui = deps.ui || {}, res = { tts: 'none', transcribe: 'none', alignment: 'none', httpRequestCount: 0, error: '' };
    var step = function (id, st, text) { try { if (ui.step) ui.step(id, st, text); } catch (e) {} };
    var emit = function (p) { try { if (ui.lessonAudio) ui.lessonAudio(jobId, p); } catch (e) {} };
    step('audio', 'run', Lx('vc.audio_prepare'));
    var script = fitScript(buildLessonAudioScript(lesson), singleLimits(gemini));
    emit({ phase: 'tts', script: script });
    var meta = { audioScriptVersion: AUDIO_SCRIPT_VERSION, ttsStatus: 'unknown', transcribeStatus: 'none', audioCreatedAt: Date.now(), manual: !!opts.manual };
    var rec = null, profile = null, retry = false, a;
    try { if (deps.store && deps.store.getAudio) rec = await deps.store.getAudio(jobId); } catch (e) { rec = null; }
    var hasAudio = !!(rec && rec.audioBlob);
    try {
      if (!gemini) throw LessonError('no_key', Lx('vc.kind.no_key'), { ttsInfo: { httpRequestCount: 0 }, ttsStatus: 'failed' });
      var catalog = gemini.voiceCatalog || null;
      retry = !hasAudio && !!(rec && validVoiceProfile(rec.pendingVoiceProfile, catalog));
      profile = retry ? rec.pendingVoiceProfile : selectVoicePair(catalog);
      step('audio', 'run', Lx('vc.audio_single'));
      a = await createSingleLessonAudio(gemini, script, { jobId: jobId, profile: profile });
      res.httpRequestCount = a.httpRequestCount || 1;
    } catch (e) {
      res.httpRequestCount = (e.ttsInfo && e.ttsInfo.httpRequestCount) || 0;
      res.tts = e.ttsStatus === 'unknown' ? 'unknown' : 'fail';
      res.error = e.ttsStatus === 'unknown'
        ? Lx('vc.audio_unknown', { e: explain(e) })
        : explain(e);
      var status = e.ttsStatus === 'unknown' ? 'unknown' : 'failed';
      audioLog(deps, 'job=' + jobId + ' tts_synthesis_requests=' + res.httpRequestCount + ' tts_status=' + status + ' tts_retry=' + (retry ? 1 : 0) + ' kind=' + (e.kind || '') + ' model=' + ((e.ttsInfo && e.ttsInfo.model) || '') + ' msg=' + e.message);
      var failMeta = { pendingVoiceProfile: profile, lastTtsStatus: status, lastTtsError: res.error, lastTtsHttpRequestCount: res.httpRequestCount, ttsAttemptAt: Date.now() };
      if (!hasAudio) Object.assign(failMeta, { ttsStatus: status, ttsError: res.error, ttsHttpRequestCount: res.httpRequestCount });
      try { if (deps.store && deps.store.saveLessonAudioMeta) await deps.store.saveLessonAudioMeta(jobId, failMeta); } catch (x) {}
      step('audio', 'warn', res.error + ' ' + Lx('vc.audio_kept', { btn: btnName('lv.redo_audio') }));
      step('sync', 'skip');
      emit({ phase: 'error', stage: 'tts', ttsStatus: res.tts, message: res.error, keptAudio: hasAudio });
      return res;
    }
    var blob = new Blob([a.bytes], { type: a.mime });
    var durationMs = Math.round((a.seconds || 0) * 1000) || wavDurationMs(a.bytes) || await measureBlobDuration(blob);
    audioLog(deps, 'job=' + jobId + ' tts_synthesis_requests=' + res.httpRequestCount + ' tts_status=ok tts_retry=' + (retry ? 1 : 0) + ' mode=' + a.mode + (a.voiceSplit ? ' voice_split=' + a.voiceSplit : '') + ' voice_identities=' + a.speakers + ' model=' + a.model + ' voice=' + a.voice + ' mime=' + a.mime + ' bytes=' + blob.size + ' duration_ms=' + durationMs + (a.finishReason ? ' finish=' + a.finishReason : ''));
    Object.assign(meta, { ttsStatus: 'ok', ttsError: '', lastTtsStatus: 'ok', lastTtsError: '', ttsModel: a.model, ttsVoice: a.voice, ttsSpeakers: a.speakers, ttsMode: a.mode, ttsVoiceSplit: a.voiceSplit, ttsRetry: retry,
      ttsHttpRequestCount: res.httpRequestCount, voiceProfile: Object.assign({}, profile, { tts_model: a.model }), pendingVoiceProfile: null,
      characterRegistry: script.characters, channelMap: a.plan.channel_map, teacher: script.teacher, condensed: script.condensed,
      audioMime: a.mime, audioDurationMs: durationMs, audioBytes: blob.size, audioScript: script.segments, audioTimeline: null, audioTimelineVersion: AUDIO_TIMELINE_VERSION });
    if (script.expectedDurationHint && durationMs && durationMs < script.expectedDurationHint * 0.4) meta.ttsWarning = 'audio_shorter_than_expected';
    var saved = false;
    try { await deps.store.saveLessonAudio(jobId, blob, meta); saved = true; } catch (e) { audioLog(deps, 'job=' + jobId + ' save_failed ' + (e && e.message)); }
    res.tts = 'ok'; res.saved = saved;
    step('audio', saved ? 'ok' : 'warn', saved ? Lx('vc.audio_made') + ' ' + (durationMs ? Lx('vc.seconds', { n: Math.round(durationMs / 1000) }) : '') : Lx('vc.audio_unsaved'));
    emit({ phase: 'tts_done', blob: blob, durationMs: durationMs, saved: saved, meta: meta });
    var sync = await syncLessonAudio(deps, jobId, gemini, blob, durationMs, script, { saved: saved, bytes: a.bytes });
    res.transcribe = sync.transcribe; res.alignment = sync.alignment; res.timeline = sync.timeline;
    return res;
  }

  function transcribeHints(segments) {
    var codes = [];
    (segments || []).forEach(function (s) { if (s.language && s.language !== 'en-US' && codes.indexOf(s.language) < 0) codes.push(s.language); });
    return codes.concat('en-US');
  }

  async function syncLessonAudio(deps, jobId, gemini, blob, durationMs, script, opts) {
    opts = opts || {};
    var ui = deps.ui || {}, out = { transcribe: 'none', alignment: 'none', timeline: null, error: '' };
    var step = function (id, st, text) { try { if (ui.step) ui.step(id, st, text); } catch (e) {} };
    var emit = function (p) { try { if (ui.lessonAudio) ui.lessonAudio(jobId, p); } catch (e) {} };
    step('sync', 'run', Lx('vc.sync_start'));
    emit({ phase: 'sync' });
    var trModel = opts.transcribeModel || transcribeModel();
    var timeline = { audio_timeline_version: AUDIO_TIMELINE_VERSION, audio_script_version: AUDIO_SCRIPT_VERSION, transcribe_model: trModel,
      transcribe_status: 'failed', alignment_status: 'failed', audio_duration_ms: durationMs || 0, created_at: Date.now(), segments: [], summary: null, error: '' };
    var counter = { upload: 0, transcribe: 0 };
    try {
      var keys = gemini && gemini.usableKeys ? gemini.usableKeys() : [];
      var fetchFn = deps.fetch || (gemini && gemini.fetch) || (typeof fetch !== 'undefined' ? fetch.bind(root) : null);
      var trOpts = { fetch: fetchFn, keys: keys, counter: counter, sleep: deps.sleep, model: trModel, fallbackModels: opts.transcribeModel ? [] : transcribeModels(), timeoutMs: (gemini && gemini.limits && gemini.limits.transcribe_timeout_ms) || 0 };
      var tr = await transcribeLessonAudio(blob, Object.assign({}, trOpts, { durationMs: durationMs, languageCodes: opts.languageCodes === undefined ? transcribeHints(script.segments) : opts.languageCodes }));
      timeline.transcribe_status = 'completed'; out.transcribe = 'ok'; if (tr.model) timeline.transcribe_model = tr.model;
      timeline.transcribe_language_codes = tr.languageCodes || [];
      var bytes = opts.bytes || null;
      if (!bytes) { try { if (blob && typeof blob.arrayBuffer === 'function') bytes = new Uint8Array(await blob.arrayBuffer()); } catch (e0) { bytes = null; } }
      var act = await audioActivityFromBlob(null, bytes);
      var words = tr.words, al = alignLessonTimeline(script.segments, words, durationMs, { activity: act });
      counter.alignment_ops = 1;
      var plan = act && opts.englishPass !== false ? englishRetryWindows(script.segments, al.segments, durationMs || al.summary.duration_ms) : [];
      if (plan.length) {
        var ep = { status: 'skipped', windows: plan.length, window_ms: plan.reduce(function (n, x) { return n + x.b - x.a; }, 0) };
        try {
          var slice = buildSliceWav(bytes, plan);
          if (slice) {
            counter.english_pass = 1;
            var tr2 = await transcribeLessonAudio(new Blob([slice.bytes], { type: 'audio/wav' }), Object.assign({}, trOpts, { durationMs: slice.duration_ms, languageCodes: ['en-US'] }));
            var mapped = mapSliceWords(tr2.words, slice.map);
            var inWin = function (w) { var m = (w.start_ms + w.end_ms) / 2; return slice.map.some(function (x) { return m >= x.a && m <= x.b; }); };
            var merged = words.filter(function (w) { return !inWin(w); }).concat(mapped).sort(function (x, y) { return x.start_ms - y.start_ms; });
            var al2 = alignLessonTimeline(script.segments, merged, durationMs, { activity: act });
            counter.alignment_ops++;
            ep.status = 'completed'; ep.words = mapped.length; ep.matched_before = al.summary.matched; ep.matched_after = al2.summary.matched;
            if (al2.summary.matched > al.summary.matched && al2.summary.playable >= al.summary.playable) { al = al2; words = merged; ep.used = true; } else ep.used = false;
          }
        } catch (e2) { ep.status = 'failed'; ep.error = (e2.kind || 'error') + ': ' + redact(explain(e2)).slice(0, 160); }
        timeline.english_pass = ep;
      }
      timeline.segments = al.segments; timeline.summary = al.summary; timeline.alignment_status = al.status;
      timeline.audio_activity = act ? { source: act.source, threshold_db: act.threshold_db, floor_db: act.floor_db, peak_db: act.peak_db, speech_intervals: act.speech.length } : null;
      timeline.transcript_words = words.slice(0, 8000).map(function (w) { return [w.word, w.start_ms, w.end_ms]; });
      if (!(durationMs > 0)) timeline.audio_duration_ms = al.summary.duration_ms;
      out.alignment = al.status;
    } catch (e) {
      out.transcribe = 'fail'; out.alignment = 'failed';
      timeline.error = (e.kind || 'error') + ': ' + redact(explain(e)).slice(0, 240);
      out.error = explain(e);
    }
    timeline.transcribe_http = counter;
    out.timeline = timeline;
    var sm = timeline.summary, lang = function (code) { var x = sm && sm.by_language && sm.by_language[code]; return x ? x.playable + '/' + x.segments : '0/0'; };
    audioLog(deps, 'job=' + jobId + ' transcribe_model=' + trModel + ' transcribe_status=' + timeline.transcribe_status + ' alignment=' + timeline.alignment_status + ' upload_http=' + counter.upload + ' transcribe_http=' + counter.transcribe + (counter.language_fallback ? ' language_fallback=' + counter.language_fallback : '') + ' alignment_ops=' + (counter.alignment_ops || 0) + ' tts_http_request_count_in_sync=0'
      + (sm ? ' matched=' + sm.matched + ' estimated=' + sm.estimated + ' playable=' + sm.playable + '/' + sm.segments + Object.keys(sm.by_language || {}).map(function (code) { return ' ' + code.split('-')[0] + '=' + lang(code); }).join('') + ' gap_source=' + (sm.gap_fill ? sm.gap_fill.source : 'none') : '')
      + (timeline.english_pass ? ' english_pass=' + timeline.english_pass.status + (timeline.english_pass.used ? '(used ' + timeline.english_pass.matched_before + '->' + timeline.english_pass.matched_after + ')' : '') : '') + (timeline.error ? ' err=' + timeline.error : ''));
    try { if (deps.store && deps.store.saveLessonAudioMeta) await deps.store.saveLessonAudioMeta(jobId, { audioTimeline: timeline, audioTimelineVersion: AUDIO_TIMELINE_VERSION, transcribeStatus: timeline.transcribe_status, alignmentStatus: timeline.alignment_status }); } catch (e) {}
    if (out.transcribe !== 'ok') step('sync', 'warn', Lx('vc.sync_incomplete', { e: out.error, btn: btnName('lv.resync') }));
    else if (out.alignment === 'ok') step('sync', 'ok', Lx('vc.synced'));
    else if (out.alignment === 'partial') step('sync', 'warn', Lx('lv.synced_part', { ok: sm.playable, n: sm.segments }));
    else step('sync', 'warn', Lx('lv.no_match'));
    emit({ phase: 'done', timeline: timeline, transcribe: out.transcribe, alignment: out.alignment, message: out.error });
    return out;
  }

  async function retimeLessonAudio(deps, jobId, lesson, gemini) {
    var rec = deps.store && deps.store.getAudio ? await deps.store.getAudio(jobId) : null;
    if (!rec || !rec.audioBlob) {
      var msg = Lx('vc.no_file');
      try { if (deps.ui && deps.ui.lessonAudio) deps.ui.lessonAudio(jobId, { phase: 'error', stage: 'sync', message: msg }); } catch (e) {}
      return { transcribe: 'fail', alignment: 'failed', error: msg };
    }
    var script = buildLessonAudioScript(lesson);
    var bytes = null;
    try { if (typeof rec.audioBlob.arrayBuffer === 'function') bytes = new Uint8Array(await rec.audioBlob.arrayBuffer()); } catch (e) { bytes = null; }
    var dur = rec.audioDurationMs || (bytes && wavDurationMs(bytes)) || await measureBlobDuration(rec.audioBlob);
    return syncLessonAudio(deps, jobId, gemini, rec.audioBlob, dur, script, { bytes: bytes });
  }

  var api = {
    STEPS: STEPS, redact: redact, uid: uid, LessonError: LessonError, classifyHttp: classifyHttp, explain: explain, KIND_VI: KIND_VI,
    parseLessonJson: parseLessonJson, createGemini: createGemini, splitForTts: splitForTts, decodeAudio: decodeAudio, pcmToWav: pcmToWav,
    joinAudio: joinAudio, extractAudio: extractAudio, lessonAudioText: lessonAudioText, lessonGuidanceVi: lessonGuidanceVi, lessonGuide: lessonGuide,
    imagePromptRequest: imagePromptRequest, createLesson: createLesson, finishLesson: finishLesson, makeImage: makeImage, makeAudio: makeAudio,
    apiErrorVi: apiErrorVi,
    AUDIO_SCRIPT_VERSION: AUDIO_SCRIPT_VERSION, AUDIO_TIMELINE_VERSION: AUDIO_TIMELINE_VERSION, TRANSCRIBE_MODEL: TRANSCRIBE_MODEL, SINGLE_AUDIO_DEFAULTS: SINGLE_AUDIO_DEFAULTS,
    lessonDialogueScenes: lessonDialogueScenes, dialogueSegmentId: dialogueSegmentId, contextSegmentId: contextSegmentId,
    buildLessonAudioScript: buildLessonAudioScript, characterRegistry: characterRegistry, lineCue: lineCue, cueText: cueText, normGender: normGender, guessGender: guessGender,
    MULTI_SPEAKER_VOICES: MULTI_SPEAKER_VOICES, VOICE_CATALOG_VERSION: VOICE_CATALOG_VERSION, CHANNEL_OF: CHANNEL_OF, catalogPools: catalogPools, selectVoicePair: selectVoicePair,
    validVoiceProfile: validVoiceProfile, voicePlan: voicePlan, resolveTeacher: resolveTeacher, estimateTokens: estimateTokens, fitScript: fitScript, isSpeechMetadataModel: isSpeechMetadataModel,
    preflightSingleTts: preflightSingleTts, createSingleLessonAudio: createSingleLessonAudio,
    transcribeLessonAudio: transcribeLessonAudio, parseTranscribeWords: parseTranscribeWords, offsetMs: offsetMs, transcribeBody: transcribeBody,
    alignTokens: alignTokens, alignLessonTimeline: alignLessonTimeline, segmentPlayable: segmentPlayable, wavDurationMs: wavDurationMs,
    TRANSCRIBE_LANGUAGE_HINT: TRANSCRIBE_LANGUAGE_HINT, audioActivity: audioActivity, wordsActivity: wordsActivity, parseWavPcm: parseWavPcm,
    englishRetryWindows: englishRetryWindows, buildSliceWav: buildSliceWav, mapSliceWords: mapSliceWords, ENGLISH_PASS_GAP_MS: ENGLISH_PASS_GAP_MS,
    makeLessonAudio: makeLessonAudio, syncLessonAudio: syncLessonAudio, retimeLessonAudio: retimeLessonAudio, checkLessonVoices: checkLessonVoices,
  };
  root.VipLessonCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
