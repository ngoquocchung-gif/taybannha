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

  var SPENT = ['bad_json', 'empty', 'max_tokens', 'blocked', 'timeout'];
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
  var KIND_VI = {};
  ['no_key', 'key_invalid', 'all_keys_invalid', 'quota', 'no_free_tier', 'model_not_found', 'no_model', 'bad_request', 'region_blocked', 'forbidden', 'server', 'overloaded', 'timeout', 'network', 'max_tokens', 'bad_json', 'empty', 'blocked', 'budget', 'bad_audio', 'cancelled'].forEach(function (k) {
    Object.defineProperty(KIND_VI, k, { enumerable: true, get: function () { return Lx((k === 'cancelled' ? 'vz.c.' : 'vc.kind.') + k); } });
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

  function fetchWithTimeout(fetchFn, url, options, ms, signal) {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (signal && controller) { if (signal.aborted) controller.abort(); else signal.addEventListener('abort', function () { controller.abort(); }, { once: true }); }
    var timer = setTimeout(function () { if (controller) controller.abort(); }, ms);
    var opts = Object.assign({}, options, controller ? { signal: controller.signal } : {});
    return Promise.resolve().then(function () { return fetchFn(url, opts); }).then(
      function (r) { clearTimeout(timer); return r; },
      function (e) {
        clearTimeout(timer);
        if (signal && signal.aborted) throw LessonError('cancelled', Lx('vz.c.cancelled'));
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
        { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) }, timeoutMs, options.signal);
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

    async function rotateCalls(models, budget, attempt, label, once) {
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
            if (kind === 'cancelled' || once && SPENT.indexOf(kind) >= 0) throw e;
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
      var r = await rotateCalls(opts.models || options.models, budget, attempt, opts.label || 'text', opts.once);
      return { data: r.value, model: r.model, keyIndex: r.keyIndex, calls: r.calls };
    }



    function ttsLessonBody(plan) {
      var multi = plan.speakers.length === 2;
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
        : { voiceConfig: { voice: plan.speakers[0].voice } };
      return { contents: [{ role: 'user', parts: parts }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: speech } };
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
        info.model = model; info.voice = voiceLabel(plan); info.speakers = plan.speakers.length;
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

    return { generateJson: generateJson, speak: sendTts, fetch: fetchFn, state: state, limits: limits, usableKeys: usableKeys, keys: keys, voiceCatalog: options.ttsVoiceCatalog || null };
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

  function gs(v) { return v == null ? '' : String(v).replace(/\s+/g, ' ').trim(); }

  var STEPS = ['prepare', 'generate', 'validate', 'save', 'image'];

  function apiErrorVi(e, what) {
    if (!e) return Lx('vc.failed', { what: what });
    if (e.kind === 'network' || e.kind === 'timeout') return Lx('vc.net');
    if (e.httpStatus === 401) return Lx('vc.expired');
    if (e.name === 'LessonError') return explain(e);
    var m = e.data && e.data.message;
    return m ? redact(m) : Lx('vc.failed', { what: what });
  }

  async function writeLesson(deps, ctx, step) {
    var kept = null;
    try { kept = deps.drafts ? await deps.drafts.get(ctx.job_id) : null; } catch (e) { kept = null; }
    if (kept && kept.data) { step('generate', 'ok', Lx('vc.reused')); return kept; }
    step('generate', 'run', '');
    deps.api.post('/api/vip/lesson/stage', { job_id: ctx.job_id, stage: 'GENERATING' }).catch(function () {});
    var startedAt = Date.now();
    var tick = setInterval(function () { step('generate', 'run', Lx('vc.seconds', { n: Math.round((Date.now() - startedAt) / 1000) })); }, 1000);
    try {
      var g = await deps.makeGemini(ctx).generateJson(ctx.prompt, { label: 'lesson', once: true });
      kept = { data: g.data, model: g.model };
      try { if (deps.drafts) await deps.drafts.set(ctx.job_id, kept); } catch (e) {  }
      step('generate', 'ok', '');
      return kept;
    } catch (e) {
      deps.api.post('/api/vip/lesson/stage', { job_id: ctx.job_id, stage: 'FAILED', failed_step: 'generate', error: (e.kind || 'error') + ': ' + redact(e.message) }).catch(function () {});
      throw e;
    } finally { clearInterval(tick); }
  }

  async function createLesson(deps, request) {
    request = request || {};
    var api = deps.api, step = deps.ui.step, result = { ok: false, jobId: '', lesson: null, image: 'none' };
    function fail(at, message, code, retry) { step(at, 'fail', message); return Object.assign(result, { failedStep: at, error: message, code: code, retry: retry || '' }); }
    function dropDraft() { return Promise.resolve(deps.drafts && deps.drafts.del(result.jobId)).catch(function () {}); }

    step('prepare', 'run', '');
    var ctx;
    try {
      ctx = await api.post('/api/vip/lesson/context', { topic: request.topic || '', level: request.level || '', client_request_id: request.requestId || uid(), resume_job_id: request.resumeJobId || '' });
    } catch (e) { return fail('prepare', apiErrorVi(e, Lx('vc.what.check')), e.kind || 'api', 'restart'); }
    result.jobId = ctx.job_id;
    if (deps.onJob) deps.onJob(ctx.job_id);
    var lesson = ctx.already_done ? ctx.lesson : null;
    if (!lesson && !deps.makeGemini(ctx).keys().length) return fail('prepare', KIND_VI.no_key, 'no_key', 'resume');
    if (!lesson && !(ctx.models || []).length) return fail('prepare', KIND_VI.no_model, 'no_model', 'resume');
    step('prepare', 'ok', '');

    if (!lesson) {
      var written;
      try { written = await writeLesson(deps, ctx, step); }
      catch (e) { return fail('generate', explain(e), e.kind || 'gemini', 'resume'); }
      step('validate', 'run', '');
      try {
        lesson = (await api.post('/api/vip/lesson/submit', { job_id: ctx.job_id, lesson: written.data, model: written.model })).lesson;
        await dropDraft();
      } catch (e) {
        var code = (e.data && e.data.error_code) || e.kind || 'api', refused = [404, 409, 422].indexOf(e.httpStatus) >= 0;
        if (refused) await dropDraft();
        return fail('validate', apiErrorVi(e, Lx('vc.what.save')), code, refused ? 'new' : 'resume');
      }
    }
    step('validate', 'ok', '');
    step('save', 'run', '');
    try { await deps.store.save(lesson, ctx.job_id); }
    catch (e) { return fail('save', Lx('vz.c.storage'), 'storage', 'resume'); }
    step('save', 'ok', '');
    Object.assign(result, { ok: true, lesson: lesson });
    if (deps.wantImage && deps.wantImage()) {
      step('image', 'run', '');
      try { await deps.store.saveImage(lesson.lessonId, await makeImage(deps, ctx.job_id)); result.image = 'ok'; step('image', 'ok', ''); }
      catch (e) { result.image = 'fail'; step('image', 'warn', Lx('vc.image_kept')); }
    } else step('image', 'skip', '');
    return result;
  }

  async function localizeLesson(deps, lesson, support) {
    var request = { lesson: lesson, support: support }, ctx = await deps.api.post('/api/vip/lesson/localize', request);
    var g = await deps.makeGemini(ctx).generateJson(ctx.prompt, { label: 'localize', once: true });
    var done = await deps.api.post('/api/vip/lesson/localize', Object.assign({ data: g.data }, request));
    await deps.store.save(done.lesson);
    return done.lesson;
  }

  async function makeImage(deps, jobId) {
    var info = await deps.api.post('/api/vip/lesson/image', { job_id: jobId });
    var blob = await deps.api.blob(info.image_url);
    if (!blob || !(blob.size > 1000) || (blob.type && !/^image\//.test(blob.type))) throw LessonError('bad_image', Lx('vc.bad_image'));
    return blob;
  }


  var TRANSCRIBE_MODEL = 'gemini-3.5-transcribe', GEMINI_ROOT = 'https://generativelanguage.googleapis.com/';
  var TRANSCRIBE_LIMITS = { minutes: 30, timeout: 240000 };
  var GENDERS = ['male', 'female'];
  var MULTI_SPEAKER_VOICES = {
    female: ['Achernar', 'Aoede', 'Autonoe', 'Callirrhoe', 'Despina', 'Erinome', 'Gacrux', 'Kore', 'Laomedeia', 'Leda', 'Pulcherrima', 'Sulafat', 'Vindemiatrix', 'Zephyr'],
    male: ['Achird', 'Algenib', 'Algieba', 'Alnilam', 'Charon', 'Enceladus', 'Fenrir', 'Iapetus', 'Orus', 'Puck', 'Rasalgethi', 'Sadachbia', 'Sadaltager', 'Schedar', 'Umbriel', 'Zubenelgenubi'],
  };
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
  function voiceLabel(plan) { return plan.speakers.map(function (x) { return x.speaker + '=' + x.voice; }).join('+'); }
  function isSpeechMetadataModel(model) {
    var m = /gemini-(\d+)(?:\.(\d+))?/.exec(String(model).toLowerCase());
    return !!m && (+m[1] > 3 || (+m[1] === 3 && +(m[2] || 0) >= 8));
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
    var ms = opts.timeoutMs || TRANSCRIBE_LIMITS.timeout;
    var counter = opts.counter || { upload: 0, transcribe: 0 };
    if (!blob || !(blob.size > 0)) throw LessonError('bad_audio', Lx('vc.kind.bad_audio'));
    if (opts.durationMs && opts.durationMs > (opts.maxMinutes || TRANSCRIBE_LIMITS.minutes) * 60000) throw LessonError('too_long', Lx('vc.too_long_timing', { model: model }));
    var keys = (opts.keys || []).filter(Boolean);
    if (!keys.length) throw LessonError('no_key', Lx('vc.kind.no_key'));
    var mime = String(blob.type || 'audio/wav').split(';')[0].trim() || 'audio/wav', last = null;
    var codes = (opts.languageCodes || []).slice();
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
  function selectVoicePair(catalog) {
    var pools = catalogPools(catalog);
    if (!pools.male.length || !pools.female.length) throw LessonError('no_voice', Lx('vc.no_voice_pair'));
    return { male: pools.male[randomIndex(pools.male.length)], female: pools.female[randomIndex(pools.female.length)], catalog: String((catalog && catalog.version) || '') };
  }
  function validVoicePair(pair, catalog) {
    var pools = catalogPools(catalog);
    return !!pair && pools.male.indexOf(pair.male) >= 0 && pools.female.indexOf(pair.female) >= 0;
  }
  function checkPlan(plan) {
    var turns = (plan && plan.turns) || [], tags = ((plan && plan.speakers) || []).map(function (x) { return x.speaker; });
    if (!turns.length || turns.some(function (t) { return !gs(t.text); })) return Lx('vc.kind.bad_audio');
    if (!tags.length || tags.length > 2 || plan.speakers.some(function (x) { return !x.voice; }) || (tags.length === 2 && plan.speakers[0].voice === plan.speakers[1].voice)) return Lx('vc.no_voice_pair');
    return turns.some(function (t) { return tags.indexOf(t.speaker) < 0; }) ? Lx('vc.characters_invalid') : '';
  }

  var api = {
    STEPS: STEPS, KIND_VI: KIND_VI, redact: redact, uid: uid, LessonError: LessonError, classifyHttp: classifyHttp, explain: explain, apiErrorVi: apiErrorVi,
    parseLessonJson: parseLessonJson, createGemini: createGemini, decodeAudio: decodeAudio, pcmToWav: pcmToWav, extractAudio: extractAudio,
    createLesson: createLesson, localizeLesson: localizeLesson, selectVoicePair: selectVoicePair, validVoicePair: validVoicePair, isSpeechMetadataModel: isSpeechMetadataModel,
    transcribe: transcribeLessonAudio, parseTranscribeWords: parseTranscribeWords, wavDurationMs: wavDurationMs, measureBlobDuration: measureBlobDuration,
  };
  root.VipLessonCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
