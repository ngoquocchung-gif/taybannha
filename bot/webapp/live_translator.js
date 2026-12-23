(function (global) {
  'use strict';
  var WS_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
  var API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
  var APP_MODELS = (global.AppWebView && global.AppWebView.models) || null;
  function appFirst(cat, profile, fallback) { try { return (APP_MODELS && APP_MODELS.first(cat, profile, fallback)) || fallback; } catch (e) { return fallback; } }
  var LIVE_MODEL = appFirst('transcribe_live', 'newest', 'gemini-3.5-transcribe-live');
  var BATCH_MODEL = appFirst('transcribe', 'newest', 'gemini-3.5-transcribe');
  var TRANSLATION_MODEL = appFirst('text', 'lite', 'gemini-3.5-flash-lite');
  var RATE = 16000;
  var BYTES_PER_MS = RATE * 2 / 1000;
  var MIN_API_GAP_MS = 150;
  var MAX_HTTP_RETRIES = 2;

  var DEFAULT_TUNING = {
    drafts: true,
    draftDebounceMs: 450,
    draftMaxWaitMs: 1200,
    draftMinWords: 6,
    draftMinNewWords: 3,
    draftMaxPerSegment: 4,
    draftMinGapMs: 700,
    flushMinWords: 4,
    shortHoldMs: 450,
    maxHoldMs: 1500,
    softCommit: true,
    maxRunOnWords: 32,
    maxSegmentChars: 420,
    maxConcurrency: 2,
    rpm: 30, burst: 4,
    timeoutMs: 8000,
    contextSegments: 2,
    cacheSize: 200,
    thinkingLevel: '',
    clientVad: true,
    vadSilenceMs: 550, vadMinSpeechMs: 250, vadMinRms: 0.0035, vadNoiseRatio: 2.2,
    silenceGate: true,
    gateAfterMs: 1500, prerollMs: 500, keepaliveMs: 5000,
    sendChunkMs: 80,
    backlogMs: 8000,
    rotateMs: 540000,
    rotateSpeechWaitMs: 20000,
    retireGraceMs: 3000,
    maxReconnects: 6,
    pauseDisconnectMs: 45000,
    finalGraceMs: 1500,
    drainTimeoutMs: 8000,
    autosaveEvery: 8, autosaveMs: 45000
  };

  var SYSTEM_PROMPT = [
    'You are a professional live interpreter between English and Vietnamese. The input is an automatic speech-recognition transcript of what someone just said.',
    'Each request says the target language. English speech -> natural, everyday Vietnamese as Vietnamese people actually speak. Vietnamese speech -> natural, idiomatic English as native speakers actually speak.',
    'Rules:',
    '- Translate the meaning in context, never word by word. Keep it short and natural.',
    '- Keep the speaker\'s tone, emotion and register: casual stays casual, formal stays formal. Keep the sentence type: questions stay questions, commands stay commands, jokes and sarcasm stay jokes and sarcasm.',
    '- Idioms, slang, contractions and Vietnamese particles (gonna, kinda, y\'know; nhé, nha, đi, mà, á, hả) -> the natural equivalent in the target language.',
    '- Keep names, places, brands, numbers, dates, money, units and codes exactly. Translate technical, financial and IT terms by context; keep terms Vietnamese speakers normally say in English (API, email, marketing).',
    '- Vietnamese pronouns (anh, chị, em, mình, tớ, cậu...) become I/you/we/he/she by context. English "I - you" becomes "tôi - bạn" unless the context shows another form of address.',
    '- Never add, explain, summarise, comment or answer the text. Only translate.',
    '- The transcript may contain small recognition errors: use the most plausible meaning, but do not invent content.',
    '- If marked UNFINISHED, translate only what is there; do not guess the rest and do not add a final period.',
    '- CONTEXT lines only help with pronouns, subjects and forms of address; never translate or repeat them.',
    '- If the text is already in the target language, return it unchanged.',
    '- Output ONLY the translated sentence: no label, no quotes, no notes.',
    'Examples:',
    'I don\'t think that\'s gonna work. => Tôi nghĩ cách đó không ổn đâu.',
    'You know what I mean? => Bạn hiểu ý tôi chứ?',
    'Break a leg tonight! => Tối nay chúc may mắn nhé!',
    'Yeah, right, like that\'s ever gonna happen. => Ừ đúng rồi, chuyện đó mà xảy ra thì có mà mơ.',
    'Revenue grew 12% to $3.4 million in Q2 2024. => Doanh thu quý 2 năm 2024 tăng 12%, đạt 3,4 triệu USD.',
    'Cái này hơi mắc, bớt chút được không anh? => This is a bit pricey, could you knock a little off?',
    'Thôi kệ đi, không sao đâu mà. => Never mind, it\'s really no big deal.',
    'Em đến muộn mười lăm phút nhé, kẹt xe quá. => I\'ll be fifteen minutes late, the traffic is terrible.'
  ].join('\n');
  var LANG_NAME = { vi: 'Vietnamese', en: 'English', es: 'Spanish', 'pt-BR': 'Brazilian Portuguese', fr: 'French', de: 'German', it: 'Italian', ja: 'Japanese', ko: 'Korean', 'zh-Hans': 'Simplified Chinese', 'zh-Hant': 'Traditional Chinese', id: 'Indonesian', th: 'Thai', tr: 'Turkish', ru: 'Russian', ar: 'Arabic', hi: 'Hindi' };
  function languageName(code) {
    var I = global.AppI18n, info = I && I.info ? I.info(code) : null;
    return LANG_NAME[code] || (info && info.english) || code;
  }
  function supportCode(code) {
    var I = global.AppI18n, c = code || (I && I.support && I.support()) || 'vi';
    return c === 'en' ? 'vi' : c;
  }
  function systemPrompt(support) {
    if (support === 'vi') return SYSTEM_PROMPT;
    var name = languageName(support);
    return [
      'You are a professional live interpreter between English and ' + name + '. The input is an automatic speech-recognition transcript of what someone just said.',
      'Each request says the target language. Produce natural, idiomatic speech as native speakers of that language actually talk.',
      'Rules:',
      '- Translate the meaning in context, never word by word. Keep it short and natural.',
      '- Keep the speaker\'s tone, emotion, register and sentence type.',
      '- Keep names, places, brands, numbers, dates, money, units and codes exactly.',
      '- Never add, explain, summarise, comment or answer the text. Only translate.',
      '- The transcript may contain small recognition errors: use the most plausible meaning, but do not invent content.',
      '- If marked UNFINISHED, translate only what is there; do not guess the rest and do not add a final period.',
      '- CONTEXT lines only help with pronouns, subjects and forms of address; never translate or repeat them.',
      '- If the text is already in the target language, return it unchanged.',
      '- Output ONLY the translated sentence: no label, no quotes, no notes.'
    ].join('\n');
  }

  var REALCLOCK = {
    now: function () { return Date.now(); },
    setTimeout: function (fn, ms) { return setTimeout(fn, ms); },
    clearTimeout: function (id) { clearTimeout(id); }
  };

  var TERMINAL_RE = /[.?!…。！？]["'”’)\]]*$/;
  var CLAUSE_END_RE = /[,;:]["'”’)\]]*$/;
  var CONJUNCTIONS = { and: 1, but: 1, so: 1, because: 1, which: 1, then: 1, or: 1, although: 1, however: 1 };
  var NON_WORD_RE;
  try { NON_WORD_RE = new RegExp("[^\\p{L}\\p{N}\\s']", 'gu'); } catch (e) { NON_WORD_RE = /[^a-z0-9À-ỹ\s']/gi; }
  function collapse(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function wordsOf(s) { s = collapse(s); return s ? s.split(' ') : []; }
  function norm(s) { return collapse(String(s == null ? '' : s).toLowerCase().replace(/[’`]/g, "'").replace(NON_WORD_RE, ' ')); }
  var FILLERS = { um: 1, umm: 1, uh: 1, uhh: 1, uhm: 1, erm: 1, er: 1, hmm: 1, hm: 1, mm: 1, mmm: 1, mhm: 1, ah: 1, eh: 1, 'ờ': 1, 'ờm': 1, 'ừm': 1, 'ơ': 1, 'ưm': 1 };
  function isFillerOnly(s) {
    var w = norm(s).split(' ').filter(Boolean);
    if (!w.length) return true;
    for (var i = 0; i < w.length; i++) if (!FILLERS[w[i]]) return false;
    return true;
  }
  var VI_MARK_RE = /[ăâđêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/gi;
  function looksVietnamese(s) {
    var letters = (String(s).match(/[A-Za-zÀ-ỹ]/g) || []).length;
    if (letters < 2) return false;
    return (String(s).match(VI_MARK_RE) || []).length / letters >= 0.08;
  }
  var SCRIPT_RE = { ja: /[\u3040-\u30ff\u4e00-\u9fff]/, ko: /[\uac00-\ud7a3]/, 'zh-Hans': /[\u4e00-\u9fff]/, 'zh-Hant': /[\u4e00-\u9fff]/, th: /[\u0e00-\u0e7f]/, ru: /[\u0400-\u04ff]/, ar: /[\u0600-\u06ff]/, hi: /[\u0900-\u097f]/ };
  var EN_WORDS = /^(?:the|is|are|you|your|i|i'm|it's|don't|what|this|that|have|can|and|of|to|with|how|where|there|here|we|they|he|she|my|will|would|please|thank|thanks|hello|yes|okay|ok|good|morning|sorry|want|need|going|like)$/;
  function looksSupport(s, support) {
    if (support === 'vi') return looksVietnamese(s);
    if (SCRIPT_RE[support]) return SCRIPT_RE[support].test(s);
    if (/(?![a-z])\p{L}/iu.test(s)) return true;
    var words = norm(s).split(' ').filter(Boolean);
    return words.filter(function (w) { return EN_WORDS.test(w); }).length / (words.length || 1) < 0.2;
  }
  function terminalChar(s) { var m = collapse(s).match(/([.?!…])["'”’)\]]*$/); return m ? m[1] : ''; }
  var LABEL_RE = /^\s*(?:\*\*)?\s*(?:bản dịch|câu dịch|dịch|tiếng việt|tiếng anh|vietnamese|english|translation|vi|en)\s*(?:\*\*)?\s*[:：]\s*/i;
  var NOTE_RE = /^\s*\(?\s*(?:ghi chú|lưu ý|chú thích|giải thích|note|explanation)(?=[\s:：)]|$)/i;
  function cleanTranslation(text) {
    var lines = String(text || '').replace(/\r/g, '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var kept = [];
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (NOTE_RE.test(l)) break;
      if (/^(?:CONTEXT|Speaker|Người nói)\s*[:：(]/i.test(l)) continue;
      for (var g = 0; g < 3 && LABEL_RE.test(l); g++) l = l.replace(LABEL_RE, '');
      if (l) kept.push(l);
    }
    var out = collapse(kept.join(' '));
    var q = out.match(/^[“"«‘'](.*)[”"»’']$/);
    if (q) out = q[1].trim();
    out = out.replace(/\s*\((?:ghi chú|lưu ý|note)[^)]*\)\s*$/i, '');
    return out;
  }
  function splitLong(text, maxChars) {
    text = collapse(text);
    if (text.length <= maxChars) return [text];
    var target = Math.max(120, Math.round(maxChars * 0.7));
    var sentences = text.match(/[^.?!…]+[.?!…]+["'”’)\]]*|[^.?!…]+$/g) || [text];
    var out = [], cur = '';
    function pushPiece(p) {
      p = collapse(p);
      if (!p) return;
      if (p.length <= maxChars) { out.push(p); return; }
      var w = wordsOf(p), buf = [];
      for (var i = 0; i < w.length; i++) {
        buf.push(w[i]);
        var joined = buf.join(' ');
        if (joined.length >= target && (CLAUSE_END_RE.test(w[i]) || joined.length >= maxChars - 20)) { out.push(joined); buf = []; }
      }
      if (buf.length) out.push(buf.join(' '));
    }
    sentences.forEach(function (s) {
      s = collapse(s);
      if (!s) return;
      if (cur && (cur + ' ' + s).length > target) { pushPiece(cur); cur = s; } else cur = cur ? cur + ' ' + s : s;
    });
    pushPiece(cur);
    return out;
  }
  function parseRetryDelayMs(error) {
    var details = (error && error.details) || [];
    for (var i = 0; i < details.length; i++) {
      var d = details[i] && details[i].retryDelay;
      if (d) { var m = String(d).match(/([\d.]+)\s*s/); if (m) return Math.round(parseFloat(m[1]) * 1000); }
    }
    return 0;
  }
  function classifyError(status, message, code) {
    var raw = String(message || '') + ' ' + String(code || '');
    if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate.?limit|request limit/i.test(raw)) return { kind: 'quota', retryable: true };
    if (status === 'timeout') return { kind: 'timeout', retryable: true };
    if (status === 'network') return { kind: 'network', retryable: true };
    if (status === 'empty') return { kind: 'empty', retryable: !/SAFETY|BLOCK|PROHIBITED|RECITATION|SPII/i.test(raw) };
    if (status === 401 || status === 403 || /API.?key not valid|API_KEY_INVALID|API key expired|PERMISSION_DENIED|UNAUTHENTICATED/i.test(raw)) return { kind: 'auth', retryable: false };
    if (status === 404 || /NOT_FOUND|is not found|not supported for generateContent/i.test(raw)) return { kind: 'model', retryable: false, fatal: true };
    if (status >= 500 || /UNAVAILABLE|INTERNAL|DEADLINE_EXCEEDED|overloaded/i.test(raw)) return { kind: 'server', retryable: true };
    if (status === 400) return { kind: 'bad_request', retryable: false };
    return { kind: 'unknown', retryable: false };
  }
  function jitter(ms) { return Math.round(ms * (0.75 + Math.random() * 0.5)); }
  function backoffMs(attempt, base) { return jitter(Math.min(30000, base * Math.pow(2, Math.max(0, attempt)))); }

  function quotaKind(raw) {
    raw = String(raw || '');
    if (/per.?day|PerDay|daily|\bRPD\b/i.test(raw)) return 'day';
    if (/concurrent|sessions?\b|too many (?:open|active)/i.test(raw)) return 'sessions';
    if (/token/i.test(raw)) return 'tpm';
    return 'minute';
  }
  function isQuotaText(raw) { return /429|RESOURCE_EXHAUSTED|quota|request limit|rate.?limit/i.test(String(raw || '')); }
  function tx(key, vars) { return global.AppI18n.t(key, vars); }
  function quotaMessage(message) {
    var raw = String(message || '');
    if (isQuotaText(raw)) {
      var k = quotaKind(raw);
      return tx(k === 'day' ? 'lc.q_day' : k === 'sessions' ? 'lc.q_sessions' : k === 'tpm' ? 'lc.q_tpm' : 'lc.q_min');
    }
    if (/403|PERMISSION_DENIED|not authorized/i.test(raw)) return tx('lc.q_denied');
    return tx('lc.q_unknown');
  }
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
  function pacedFetch(fetcher) {
    var queue = global.__V12_TRANSLATOR_HTTP_QUEUE__ || Promise.resolve();
    var run = queue.then(async function () {
      var last = Number(global.__V12_TRANSLATOR_HTTP_LAST__ || 0), wait = Math.max(0, 2500 - (Date.now() - last));
      if (wait) await sleep(wait);
      global.__V12_TRANSLATOR_HTTP_LAST__ = Date.now();
      var attempt = 0;
      while (true) {
        var response = await fetcher();
        if (response.ok || [429, 500, 502, 503, 504].indexOf(response.status) < 0 || attempt >= MAX_HTTP_RETRIES) return response;
        var retryAfter = 0; try { retryAfter = Number(response.headers && response.headers.get('Retry-After')) * 1000 || 0; } catch (e) {}
        await sleep(Math.max(retryAfter, backoffMs(attempt, 1500))); attempt++;
      }
    });
    global.__V12_TRANSLATOR_HTTP_QUEUE__ = run.catch(function () {});
    return run;
  }
  function b64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
  function pcmToWav(chunks) {
    var length = chunks.reduce(function (n, x) { return n + x.length; }, 0), pcm = new Uint8Array(length), offset = 0;
    chunks.forEach(function (x) { pcm.set(x, offset); offset += x.length; });
    var wav = new ArrayBuffer(44 + pcm.length), view = new DataView(wav), bytes = new Uint8Array(wav);
    function str(pos, s) { for (var i = 0; i < s.length; i++) bytes[pos + i] = s.charCodeAt(i); }
    str(0, 'RIFF'); view.setUint32(4, 36 + pcm.length, true); str(8, 'WAVE'); str(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true);
    view.setUint16(34, 16, true); str(36, 'data'); view.setUint32(40, pcm.length, true); bytes.set(pcm, 44);
    return b64(bytes);
  }
  function toBytes(pcm) {
    if (!pcm) return null;
    if (pcm instanceof Uint8Array) return new Uint8Array(pcm);
    if (typeof Int16Array !== 'undefined' && pcm instanceof Int16Array) return new Uint8Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength));
    if (pcm instanceof ArrayBuffer) return new Uint8Array(pcm.slice(0));
    if (ArrayBuffer.isView && ArrayBuffer.isView(pcm)) return new Uint8Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength));
    return null;
  }
  function pcmRms(bytes) {
    var n = bytes.length >> 1; if (!n) return 0;
    var view = new DataView(bytes.buffer, bytes.byteOffset, n * 2), sum = 0, step = n > 512 ? 2 : 1, count = 0;
    for (var i = 0; i < n; i += step) { var v = view.getInt16(i * 2, true) / 32768; sum += v * v; count++; }
    return Math.sqrt(sum / Math.max(1, count));
  }
  function concatBytes(list, total) {
    var out = new Uint8Array(total), o = 0;
    for (var i = 0; i < list.length; i++) { out.set(list[i], o); o += list[i].length; }
    return out;
  }
  function newStats() {
    return { draftRequests: 0, finalRequests: 0, ok: 0, errorCount: 0, errors: {}, retries: 0, promotedDrafts: 0, cacheHits: 0,
      skipped: 0, passthrough: 0, enToVi: 0, viToEn: 0, duplicates: 0, staleDiscarded: 0, lateDrafts: 0, draftsDropped: 0, softCommits: 0,
      tokensIn: 0, tokensOut: 0, tokensThought: 0, finalLatency: [], draftLatency: [], apiMs: [], finals: 0, failed: 0,
      rotations: 0, reconnects: 0, audioSentMs: 0, audioGatedMs: 0, streamEnds: 0 };
  }
  function avg(a) { return a.length ? Math.round(a.reduce(function (x, y) { return x + y; }, 0) / a.length) : 0; }
  function pct(a, p) { if (!a.length) return 0; var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; }
  function pushBounded(arr, v, max) { arr.push(v); if (arr.length > (max || 300)) arr.shift(); }

  function KeyPool(clock) { this.clock = clock; this.keys = []; this.state = []; this.index = 0; }
  KeyPool.prototype.setKeys = function (keys) {
    this.keys = keys.slice();
    this.state = keys.map(function () { return { cooldownUntil: 0, dead: false }; });
    this.index = 0;
  };
  KeyPool.prototype.alive = function () { return this.state.some(function (s) { return !s.dead; }); };
  KeyPool.prototype.pick = function () {
    var now = this.clock.now(), n = this.keys.length, i, s;
    for (var k = 0; k < n; k++) {
      i = (this.index + k) % n; s = this.state[i];
      if (!s.dead && s.cooldownUntil <= now) { this.index = i; return { index: i, key: this.keys[i], waitMs: 0 }; }
    }
    var best = -1;
    for (i = 0; i < n; i++) { s = this.state[i]; if (!s.dead && (best < 0 || s.cooldownUntil < this.state[best].cooldownUntil)) best = i; }
    if (best < 0) return null;
    return { index: best, key: this.keys[best], waitMs: Math.max(0, this.state[best].cooldownUntil - now) };
  };
  KeyPool.prototype.cool = function (i, ms) {
    var s = this.state[i]; if (!s) return;
    s.cooldownUntil = Math.max(s.cooldownUntil, this.clock.now() + ms);
    if (i === this.index && this.keys.length > 1) this.index = (i + 1) % this.keys.length;
  };
  KeyPool.prototype.kill = function (i) {
    var s = this.state[i]; if (!s) return;
    s.dead = true;
    if (i === this.index && this.keys.length > 1) this.index = (i + 1) % this.keys.length;
  };

  function RateLimiter(clock, rpm, burst) {
    this.clock = clock; this.baseRpm = Math.max(1, rpm); this.rpm = this.baseRpm; this.burst = Math.max(1, burst);
    this.tokens = this.burst; this.last = clock.now(); this.penaltyUntil = 0; this.lastStart = -Infinity;
  }
  RateLimiter.prototype.refill = function () {
    var now = this.clock.now();
    if (this.penaltyUntil && now >= this.penaltyUntil) { this.rpm = this.baseRpm; this.penaltyUntil = 0; }
    this.tokens = Math.min(this.burst, this.tokens + (now - this.last) * this.rpm / 60000);
    this.last = now;
  };
  RateLimiter.prototype.wait = function (reserve) {
    this.refill();
    var now = this.clock.now(), need = 1 + (reserve || 0);
    var gap = Math.max(0, MIN_API_GAP_MS - (now - this.lastStart));
    if (this.tokens >= need) return gap;
    return Math.max(gap, Math.ceil((need - this.tokens) * 60000 / this.rpm));
  };
  RateLimiter.prototype.take = function () { this.refill(); this.tokens -= 1; this.lastStart = this.clock.now(); };
  RateLimiter.prototype.penalize = function () {
    this.refill();
    this.rpm = Math.max(4, this.rpm / 2); this.penaltyUntil = this.clock.now() + 120000; this.tokens = Math.min(this.tokens, 0);
  };

  function Interpreter(o) {
    this.clock = o.clock; this.doFetch = o.fetch; this.keys = o.keyPool; this.models = o.models; this.t = o.tuning; this.emit = o.emit; this.support = supportCode(o.support);
    this.limiter = new RateLimiter(this.clock, this.t.rpm, this.t.burst);
    this.segs = []; this.byId = {}; this.nextSeq = 0; this.open = null;
    this.finalQueue = []; this.draftJob = null; this.active = 0; this.inflight = {};
    this.reqSeq = 0; this.generation = 1; this.closed = false; this.draining = false; this.fatal = '';
    this.pumpTimer = null; this.lastDraftStartAt = -Infinity; this.quotaUntil = 0; this.quotaStreak = 0;
    this.cache = typeof Map !== 'undefined' ? new Map() : null;
    this.legacyIdx = 0; this.thinkingDisabled = false; this.drainWaiters = []; this.segWaiters = {};
    this.stats = newStats(); this.statsTimer = null;
  }
  Interpreter.prototype.now = function () { return this.clock.now(); };
  Interpreter.prototype.view = function (s) {
    return { id: s.id, seq: s.seq, source: s.source, final: s.sourceFinal, state: s.state, translation: s.translation, draft: s.draft,
      latencyMs: s.latencyMs, sourceLanguage: s.sourceLanguage, targetLanguage: s.targetLanguage, error: s.error, via: s.via || '' };
  };
  Interpreter.prototype.legacyItem = function (s, text) {
    return { seq: s.seq, source: s.source, translation: text == null ? s.translation : text,
      source_language: s.sourceLanguage === 'en' ? 'en' : this.support, target_language: s.targetLanguage === 'en' ? 'en' : this.support };
  };
  Interpreter.prototype._direction = function (src) {
    var mode = String(this.t.direction || 'auto');
    var sup = this.support, native = looksSupport(src, sup);
    if (mode === 'en-vi') return { from: native ? sup : 'en', to: sup };
    if (mode === 'vi-en') return { from: native ? sup : 'en', to: 'en' };
    return native ? { from: sup, to: 'en' } : { from: 'en', to: sup };
  };
  Interpreter.prototype._emitSeg = function (s) { this.emit('segment', this.view(s)); };
  Interpreter.prototype._newSeg = function () {
    var s = { id: 's' + this.nextSeq, seq: this.nextSeq++, source: '', finalBuf: '', tail: '', tailUtt: null, sourceFinal: false, rev: 0,
      state: 'listening', translation: '', draft: '', draftSource: '', draftRev: -1, draftCount: 0, lastDraftWords: 0,
      createdAt: this.now(), changedAt: this.now(), finalAt: 0, translatedAt: 0, latencyMs: 0, sourceLanguage: 'en', targetLanguage: this.support, draftTo: '', error: '',
      holdStart: 0, holdTimer: null, draftTimer: null, draftFirstPendingAt: 0, draftDirty: false, inflightDraft: null, inflightFinal: null, done: false };
    this.segs.push(s); this.byId[s.id] = s;
    return s;
  };
  Interpreter.prototype._clearTimers = function (s) {
    if (s.holdTimer) { this.clock.clearTimeout(s.holdTimer); s.holdTimer = null; }
    if (s.draftTimer) { this.clock.clearTimeout(s.draftTimer); s.draftTimer = null; }
  };
  Interpreter.prototype._refreshOpen = function (s) {
    var src = collapse(s.finalBuf + ' ' + s.tail);
    if (src === s.source) return;
    s.source = src; s.rev++; s.changedAt = this.now();
    if (!src) { this._emitSeg(s); return; }
    var d = this._direction(src); s.sourceLanguage = d.from; s.targetLanguage = d.to;
    this._emitSeg(s);
    this._scheduleDraft(s);
  };

  function newUtterance() { return { interim: '', committed: 0, committedNorm: [], prevTail: [], mode: 'cumulative', deltaVotes: 0 }; }

  Interpreter.prototype.updateInterim = function (utt, text) {
    if (this.closed) return;
    var words = wordsOf(text);
    var tailWords = words.slice(Math.min(utt.committed, words.length));
    if (this.t.softCommit) {
      var cut = this._stableCut(utt, tailWords);
      if (cut > 0) {
        this._softCommit(utt, tailWords.slice(0, cut));
        tailWords = tailWords.slice(cut);
        utt.prevTail = tailWords.slice();
      } else utt.prevTail = tailWords.slice();
    }
    var tail = tailWords.join(' ');
    var s = this.open;
    if (!s) { if (!tail) return; s = this.open = this._newSeg(); }
    if (s.tailUtt && s.tailUtt !== utt && !tail) return;
    s.tail = tail; s.tailUtt = utt;
    this._refreshOpen(s);
  };
  Interpreter.prototype._stableCut = function (utt, tailWords) {
    var prev = utt.prevTail || [];
    var limit = Math.min(tailWords.length - 2, prev.length - 1), best = -1, stable = 0;
    for (var j = 0; j <= limit; j++) {
      if (norm(tailWords[j]) !== norm(prev[j])) break;
      stable = j + 1;
      if (TERMINAL_RE.test(tailWords[j]) && j + 1 >= 4) best = j;
    }
    if (best >= 0) return best + 1;
    if (tailWords.length >= this.t.maxRunOnWords && stable >= 12) {
      for (var k = stable - 1; k >= 10; k--) {
        if (CLAUSE_END_RE.test(tailWords[k])) return k + 1;
        if (k + 1 < tailWords.length && CONJUNCTIONS[norm(tailWords[k + 1])]) return k + 1;
      }
      if (stable >= this.t.maxRunOnWords) return stable - 2;
    }
    return 0;
  };
  Interpreter.prototype._softCommit = function (utt, words) {
    var s = this.open || (this.open = this._newSeg());
    s.finalBuf = collapse(s.finalBuf + ' ' + words.join(' '));
    if (!s.tailUtt || s.tailUtt === utt) s.tail = '';
    utt.committed += words.length;
    utt.committedNorm = utt.committedNorm.concat(words.map(norm));
    this.stats.softCommits++;
    this._finalizeOpen('stable');
  };
  Interpreter.prototype._alignCommitted = function (utt, words) {
    var C = utt.committed;
    if (!C) return 0;
    if (words.length <= C - 2) return words.length;
    var tailN = utt.committedNorm.slice(-Math.min(4, C)), m = tailN.length;
    var best = C, bestScore = -1;
    for (var c = Math.max(m, C - 4); c <= Math.min(words.length, C + 4); c++) {
      var score = 0;
      for (var i = 0; i < m; i++) if (norm(words[c - m + i]) === tailN[i]) score++;
      if (score > bestScore || (score === bestScore && Math.abs(c - C) < Math.abs(best - C))) { bestScore = score; best = c; }
    }
    return Math.min(best, words.length);
  };
  Interpreter.prototype.addFinal = function (utt, text) {
    if (this.closed) return null;
    text = collapse(text);
    if (!text) return null;
    var words = wordsOf(text);
    if (utt.committed > 0) {
      var k = this._alignCommitted(utt, words);
      if (words.length <= utt.committed - 2) {
        utt.committed -= k; utt.committedNorm = utt.committedNorm.slice(k);
      } else { utt.committed = 0; utt.committedNorm = []; }
      words = words.slice(k);
    }
    utt.prevTail = []; utt.interim = '';
    if (!words.length) { if (this.open && this.open.tailUtt === utt) { this.open.tail = ''; this._refreshOpen(this.open); } return null; }
    var s = this.open;
    if (!s) s = this.open = this._newSeg();
    s.finalBuf = collapse(s.finalBuf + ' ' + words.join(' '));
    if (s.tailUtt === utt || !s.tailUtt) s.tail = '';
    this._refreshOpen(s);
    this._decideFlush(s);
    return s;
  };
  Interpreter.prototype._decideFlush = function (s) {
    var self = this, fb = s.finalBuf;
    if (!fb) return;
    if (TERMINAL_RE.test(fb) || wordsOf(fb).length >= this.t.flushMinWords) { this._finalizeOpen('final'); return; }
    var now = this.now();
    if (!s.holdStart) s.holdStart = now;
    if (s.holdTimer) this.clock.clearTimeout(s.holdTimer);
    var arm = function (ms) {
      s.holdTimer = self.clock.setTimeout(function () {
        s.holdTimer = null;
        if (self.open !== s || !s.finalBuf || self.closed) return;
        var left = s.holdStart + self.t.maxHoldMs - self.now();
        if (s.tail && left > 0) { arm(left); return; }
        self._finalizeOpen('hold');
      }, Math.max(0, ms));
    };
    arm(Math.min(this.t.shortHoldMs, s.holdStart + this.t.maxHoldMs - now));
  };
  Interpreter.prototype._finalizeOpen = function (reason) {
    var s = this.open;
    if (!s) return null;
    this.open = null;
    this._clearTimers(s);
    var tail = s.tail, tailUtt = s.tailUtt;
    var src = collapse(s.finalBuf);
    if (!src) { if (tail) this.open = s; else this._remove(s, 'empty'); return null; }
    var parts = splitLong(src, this.t.maxSegmentChars), segs = [s], now = this.now();
    s.source = parts[0]; s.finalBuf = parts[0]; s.tail = ''; s.tailUtt = null; s.sourceFinal = true; s.rev++; s.finalAt = now; s.finalReason = reason;
    for (var i = 1; i < parts.length; i++) {
      var x = this._newSeg();
      x.source = x.finalBuf = parts[i]; x.sourceFinal = true; x.rev = 1; x.finalAt = now; x.finalReason = reason + '-split';
      segs.push(x);
    }
    for (var j = 0; j < segs.length; j++) this._dispatchFinal(segs[j]);
    if (tail) { var n = this.open = this._newSeg(); n.tail = tail; n.tailUtt = tailUtt; this._refreshOpen(n); }
    return s;
  };
  Interpreter.prototype.finishOpen = function () {
    var s = this.open;
    if (!s) return;
    if (s.tail) { s.finalBuf = collapse(s.finalBuf + ' ' + s.tail); s.tail = ''; }
    this._finalizeOpen('stop');
  };
  Interpreter.prototype._remove = function (s, why) {
    this._clearTimers(s);
    s.state = 'removed'; s.error = why || ''; s.done = true;
    this._emitSeg(s);
    this._advanceLegacy();
  };
  Interpreter.prototype._prevFinal = function (s) {
    for (var i = this.segs.indexOf(s) - 1; i >= 0; i--) { var p = this.segs[i]; if (p.sourceFinal && p.state !== 'removed' && p.state !== 'skipped') return p; }
    return null;
  };
  Interpreter.prototype._cacheKey = function (src, to) { return wordsOf(src).length <= 6 ? (to || this.support) + '|' + norm(src) + '|' + terminalChar(src) : ''; };
  Interpreter.prototype._promotable = function (draftSource, finalSource) {
    if (norm(draftSource) !== norm(finalSource)) return false;
    var tf = terminalChar(finalSource);
    return !(tf === '?' || tf === '!') || terminalChar(draftSource) === tf;
  };
  Interpreter.prototype._dispatchFinal = function (s) {
    var src = s.source, now = this.now();
    var prev = this._prevFinal(s);
    if (prev && norm(prev.source) === norm(src) && (now - prev.finalAt < 1500 || (wordsOf(src).length >= 3 && now - prev.finalAt < 4000))) { this.stats.duplicates++; this._remove(s, 'duplicate'); return; }
    if (isFillerOnly(src)) { this.stats.skipped++; s.state = 'skipped'; s.done = true; this._abortJob(s.inflightDraft); this._emitSeg(s); this._advanceLegacy(); return; }
    var dir = this._direction(src);
    s.sourceLanguage = dir.from; s.targetLanguage = dir.to;
    if (dir.from === dir.to) { this.stats.passthrough++; this._abortJob(s.inflightDraft); this._applyFinal(s, src, 'passthrough'); return; }
    var ck = this.cache && this._cacheKey(src, dir.to);
    if (ck && this.cache.has(ck)) { this.stats.cacheHits++; this._abortJob(s.inflightDraft); this._applyFinal(s, this.cache.get(ck), 'cache'); return; }
    if (s.draft && s.draftTo === dir.to && this._promotable(s.draftSource, src)) { this.stats.promotedDrafts++; this._abortJob(s.inflightDraft); this._applyFinal(s, s.draft, 'promoted'); return; }
    if (s.inflightDraft && s.inflightDraft.to === dir.to && this._promotable(s.inflightDraft.source, src)) { s.inflightDraft.promote = true; s.state = 'translating'; this._emitSeg(s); return; }
    this._abortJob(s.inflightDraft);
    if (this.draftJob && this.draftJob.seg === s) this.draftJob = null;
    if (this.fatal) { this._fail(s, this.fatal); return; }
    s.state = 'translating'; this._emitSeg(s);
    this._enqueueFinal(s);
  };
  Interpreter.prototype._enqueueFinal = function (s) {
    var job = { id: ++this.reqSeq, kind: 'final', seg: s, source: s.source, rev: s.rev, attempts: 0, notBefore: 0, sourceAt: s.finalAt, to: s.targetLanguage, from: s.sourceLanguage };
    s.inflightFinal = job;
    this._insertFinal(job);
    this.pump();
  };
  Interpreter.prototype._insertFinal = function (job) {
    var q = this.finalQueue, i = q.length;
    while (i > 0 && q[i - 1].seg.seq > job.seg.seq) i--;
    q.splice(i, 0, job);
  };
  Interpreter.prototype._scheduleDraft = function (s) {
    var self = this, t = this.t;
    if (!t.drafts || this.closed || this.draining || this.fatal || s.sourceFinal || s.done) return;
    var w = wordsOf(s.source).length;
    if (w < t.draftMinWords || s.draftCount >= t.draftMaxPerSegment) return;
    if (norm(s.source) === norm(s.draftSource)) return;
    if (s.lastDraftWords && w - s.lastDraftWords < t.draftMinNewWords) return;
    var now = this.now();
    if (!s.draftFirstPendingAt) s.draftFirstPendingAt = now;
    var due = Math.min(now + t.draftDebounceMs, s.draftFirstPendingAt + t.draftMaxWaitMs);
    if (s.draftTimer) this.clock.clearTimeout(s.draftTimer);
    s.draftTimer = this.clock.setTimeout(function () { s.draftTimer = null; self._fireDraft(s); }, Math.max(0, due - now));
  };
  Interpreter.prototype._fireDraft = function (s) {
    if (s.sourceFinal || s.done || this.closed || this.draining) return;
    s.draftFirstPendingAt = 0;
    if (s.inflightDraft) { s.draftDirty = true; return; }
    if (this.now() < this.quotaUntil) return;
    if (this.draftJob && this.draftJob.seg !== s) this.stats.draftsDropped++;
    var dd = this._direction(s.source);
    if (dd.from === dd.to) return;
    this.draftJob = { id: ++this.reqSeq, kind: 'draft', seg: s, source: s.source, rev: s.rev, attempts: 0, notBefore: 0, sourceAt: s.changedAt, to: dd.to, from: dd.from };
    this.pump();
  };
  Interpreter.prototype.pump = function () {
    var self = this;
    if (this.pumpTimer) { this.clock.clearTimeout(this.pumpTimer); this.pumpTimer = null; }
    if (this.closed) return;
    var now = this.now(), wait = Infinity;
    while (this.active < this.t.maxConcurrency) {
      var job = null, idx = -1, isDraft = false;
      for (var i = 0; i < this.finalQueue.length; i++) {
        var j = this.finalQueue[i];
        if (j.notBefore <= now) { job = j; idx = i; break; }
        wait = Math.min(wait, j.notBefore - now);
      }
      if (!job && this.draftJob) {
        var d = this.draftJob;
        if (d.seg.sourceFinal || d.seg.done || this.draining) { this.draftJob = null; continue; }
        if (!this.finalQueue.length && now >= this.quotaUntil) { job = d; isDraft = true; }
        else if (now < this.quotaUntil) { this.draftJob = null; this.stats.draftsDropped++; }
      }
      if (!job) break;
      var lw = this.limiter.wait(isDraft ? 1 : 0);
      if (isDraft) lw = Math.max(lw, this.lastDraftStartAt + this.t.draftMinGapMs - now);
      var kp = this.keys.pick();
      if (!kp) { this._setFatal(tx('lc.no_key_left_tr')); break; }
      lw = Math.max(lw, kp.waitMs);
      if (lw > 0) { wait = Math.min(wait, lw); break; }
      if (isDraft) this.draftJob = null; else this.finalQueue.splice(idx, 1);
      this.limiter.take();
      if (isDraft) this.lastDraftStartAt = now;
      this._run(job, kp);
    }
    if (wait < Infinity && (this.finalQueue.length || this.draftJob))
      this.pumpTimer = this.clock.setTimeout(function () { self.pumpTimer = null; self.pump(); }, Math.max(20, wait));
    this._emitQueue();
  };
  Interpreter.prototype._emitQueue = function () {
    this.emit('queue', { pending: this.finalQueue.length + (this.draftJob ? 1 : 0), active: this.active, finals: this.finalQueue.length, quotaUntil: this.quotaUntil });
  };
  Interpreter.prototype._buildBody = function (job) {
    var s = job.seg, partial = job.kind === 'draft', n = partial ? Math.min(1, this.t.contextSegments) : this.t.contextSegments;
    var ctx = [];
    for (var i = this.segs.indexOf(s) - 1; i >= 0 && ctx.length < n; i--) {
      var p = this.segs[i];
      if (p.state === 'final' && p.seq < s.seq) ctx.unshift(p);
    }
    var lines = [];
    if (ctx.length) {
      lines.push('CONTEXT (do not translate):');
      ctx.forEach(function (c) { lines.push('Speaker: ' + c.source.slice(0, 240)); if (c.translation) lines.push('Translation: ' + c.translation.slice(0, 240)); });
      lines.push('');
    }
    var to = job.to || s.targetLanguage || this.support, from = job.from || s.sourceLanguage || 'en';
    lines.push('TRANSLATE ' + languageName(from) + ' -> ' + languageName(to) + (partial ? ' (UNFINISHED - the speaker is still talking):' : ':'));
    lines.push(job.source.slice(0, 1200));
    var words = wordsOf(job.source).length;
    var gen = { temperature: 0.2, candidateCount: 1, maxOutputTokens: Math.min(1024, Math.max(160, words * 6 + 96)) };
    job.usedThinking = false;
    if (this.t.thinkingLevel && !this.thinkingDisabled) { gen.thinkingConfig = { thinkingLevel: this.t.thinkingLevel }; job.usedThinking = true; }
    return { systemInstruction: { parts: [{ text: systemPrompt(this.support) }] }, contents: [{ role: 'user', parts: [{ text: lines.join('\n') }] }], generationConfig: gen };
  };
  Interpreter.prototype._abortJob = function (job) {
    if (!job || job.finished) return;
    job.cancelled = true;
    try { if (job.ctrl) job.ctrl.abort(); } catch (e) {}
    if (job.rejectTimeout) job.rejectTimeout(new Error('cancelled'));
  };
  Interpreter.prototype._run = function (job, kp) {
    var self = this, s = job.seg, clock = this.clock;
    this.active++; this.inflight[job.id] = job;
    job.keyIndex = kp.index; job.startedAt = this.now(); job.generation = this.generation;
    if (job.kind === 'draft') { s.inflightDraft = job; s.draftCount++; s.lastDraftWords = wordsOf(job.source).length; this.stats.draftRequests++; }
    else { job.attempts++; this.stats.finalRequests++; }
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    job.ctrl = ctrl;
    var model = String(this.models.translation || TRANSLATION_MODEL).trim().replace(/^models\//, '');
    var url = API_BASE + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(kp.key);
    var body = this._buildBody(job);
    var timeoutP = new Promise(function (_, reject) { job.rejectTimeout = reject; });
    var timer = clock.setTimeout(function () { job.timedOut = true; try { if (ctrl) ctrl.abort(); } catch (e) {} job.rejectTimeout(new Error('timeout')); }, this.t.timeoutMs);
    var req = Promise.resolve().then(function () {
      return self.doFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined });
    }).then(function (r) { return Promise.resolve(r.json ? r.json() : {}).catch(function () { return {}; }).then(function (data) { return { r: r, data: data || {} }; }); });
    Promise.race([req, timeoutP]).then(function (res) {
      if (job.cancelled || job.generation !== self.generation) { self.stats.staleDiscarded++; return; }
      pushBounded(self.stats.apiMs, self.now() - job.startedAt);
      var r = res.r, data = res.data;
      if (!r.ok) {
        var e = data.error || {};
        self._onFail(job, r.status, e.message || ('Translation API HTTP ' + r.status), e.status, parseRetryDelayMs(e));
        return;
      }
      var u = data.usageMetadata || {};
      self.stats.tokensIn += u.promptTokenCount || 0; self.stats.tokensOut += u.candidatesTokenCount || 0; self.stats.tokensThought += u.thoughtsTokenCount || 0;
      var cand = (data.candidates || [])[0] || {};
      var text = cleanTranslation(((cand.content && cand.content.parts) || []).map(function (p) { return p.text || ''; }).join(''));
      if (!text) {
        self._onFail(job, 'empty', (data.promptFeedback && data.promptFeedback.blockReason) || cand.finishReason || 'EMPTY_RESPONSE', '', 0);
        return;
      }
      self._onSuccess(job, text);
    }, function (err) {
      if (job.cancelled && !job.timedOut) { self.stats.staleDiscarded++; return; }
      if (job.generation !== self.generation) { self.stats.staleDiscarded++; return; }
      self._onFail(job, job.timedOut ? 'timeout' : 'network', String(err && err.message || err), '', 0);
    }).then(function () {
      clock.clearTimeout(timer);
      job.finished = true;
      delete self.inflight[job.id];
      self.active--;
      if (job.kind === 'draft' && s.inflightDraft === job) {
        s.inflightDraft = null;
        if (s.draftDirty && !s.sourceFinal) { s.draftDirty = false; self._scheduleDraft(s); }
      }
      self._emitStats();
      self.pump();
      self._checkDrain();
    });
  };
  Interpreter.prototype._onSuccess = function (job, text) {
    var s = job.seg;
    this.stats.ok++; this.quotaStreak = 0;
    if (job.kind === 'draft') {
      if (job.promote || (s.sourceFinal && s.state === 'translating' && !s.inflightFinal && job.to === s.targetLanguage && this._promotable(job.source, s.source))) {
        this.stats.promotedDrafts++; this._applyFinal(s, text, 'promoted'); return;
      }
      if (s.sourceFinal || s.state === 'final' || s.done) { this.stats.lateDrafts++; return; }
      if (job.rev < s.draftRev) { this.stats.staleDiscarded++; return; }
      s.draft = text; s.draftSource = job.source; s.draftRev = job.rev; s.draftTo = job.to; s.state = 'draft';
      pushBounded(this.stats.draftLatency, this.now() - job.sourceAt);
      this._emitSeg(s);
      this.emit('draft', this.legacyItem(s, text));
      return;
    }
    if (s.state === 'final' || s.done) { this.stats.duplicates++; return; }
    if (job.rev !== s.rev) { this.stats.staleDiscarded++; return; }
    var ck = this.cache && this._cacheKey(s.source, s.targetLanguage);
    if (ck) { this.cache.set(ck, text); if (this.cache.size > this.t.cacheSize) this.cache.delete(this.cache.keys().next().value); }
    this._applyFinal(s, text, 'api');
  };
  Interpreter.prototype._onFail = function (job, status, message, code, retryMs) {
    var s = job.seg, now = this.now(), self = this;
    var c = classifyError(status, message, code);
    this.stats.errorCount++; this.stats.errors[c.kind] = (this.stats.errors[c.kind] || 0) + 1;
    if (c.kind === 'quota') {
      var wait = retryMs || backoffMs(this.quotaStreak++, 2000);
      this.keys.cool(job.keyIndex, wait);
      this.limiter.penalize();
      this.quotaUntil = Math.max(this.quotaUntil, now + wait);
      if (this.draftJob) { this.draftJob = null; this.stats.draftsDropped++; }
      this.emit('quota', { retryMs: wait, kind: quotaKind(message), message: quotaMessage(message) });
    }
    if (c.kind === 'auth') {
      this.keys.kill(job.keyIndex);
      if (this.keys.alive()) c.retryable = true;
      else { c.fatal = true; }
    }
    if (c.kind === 'bad_request' && job.usedThinking && !this.thinkingDisabled) { this.thinkingDisabled = true; c.retryable = true; }
    if (c.fatal && !this.fatal) {
      var model = String(this.models.translation || TRANSLATION_MODEL);
      this._setFatal(c.kind === 'model'
        ? tx('lc.model_unavailable', { model: model, detail: String(message).slice(0, 160) })
        : tx('lc.auth_translate', { detail: String(message).slice(0, 160) }));
    }
    if (job.kind === 'draft') {
      if (job.promote) { s.state = 'translating'; this._enqueueFinal(s); }
      return;
    }
    var maxAttempts = c.kind === 'quota' ? 5 : MAX_HTTP_RETRIES + 1;
    if (c.retryable && job.attempts < maxAttempts && !this.fatal && !this.closed) {
      var other = this.keys.pick();
      var otherKeyFree = (c.kind === 'quota' || c.kind === 'auth') && other && other.index !== job.keyIndex && other.waitMs === 0;
      job.notBefore = now + (otherKeyFree ? 150 : (retryMs || backoffMs(job.attempts - 1, c.kind === 'quota' ? 2000 : 800)));
      this.stats.retries++;
      s.error = c.kind === 'quota' ? tx('lc.retry_rate') : tx('lc.retrying');
      this._emitSeg(s);
      this._insertFinal(job);
      return;
    }
    var friendly = c.kind === 'quota' ? tx('lc.f_quota') : c.kind === 'timeout' ? tx('lc.f_timeout') :
      c.kind === 'network' ? tx('lc.f_network') : c.kind === 'empty' ? tx('lc.f_empty') : (this.fatal || String(message).slice(0, 160));
    if (s.draft) { this._applyFinal(s, s.draft, 'draft-fallback'); return; }
    self._fail(s, friendly);
  };
  Interpreter.prototype._fail = function (s, message) {
    this._clearTimers(s);
    s.state = 'failed'; s.error = message; s.inflightFinal = null; s.done = true;
    this.stats.failed++;
    this._emitSeg(s);
    this._advanceLegacy();
    this._resolveSeg(s, new Error(message));
    this._checkDrain();
  };
  Interpreter.prototype._setFatal = function (message) {
    if (this.fatal) return;
    this.fatal = message;
    this.emit('error', new Error(message));
    var q = this.finalQueue.splice(0);
    for (var i = 0; i < q.length; i++) { if (q[i].seg.draft) this._applyFinal(q[i].seg, q[i].seg.draft, 'draft-fallback'); else this._fail(q[i].seg, message); }
    this.draftJob = null;
  };
  Interpreter.prototype._applyFinal = function (s, text, via) {
    if (s.state === 'final') return;
    this._clearTimers(s);
    if (via === 'promoted' || via === 'draft-fallback') {
      var tc = terminalChar(s.source);
      if (tc && !TERMINAL_RE.test(text)) text = text + tc;
    }
    var idx = this.finalQueue.indexOf(s.inflightFinal);
    if (idx >= 0) this.finalQueue.splice(idx, 1);
    s.translation = text; s.state = 'final'; s.via = via; s.translatedAt = this.now(); s.error = '';
    s.latencyMs = s.translatedAt - (s.finalAt || s.translatedAt); s.inflightFinal = null; s.done = true;
    this.stats.finals++;
    if (via !== 'passthrough') { if (s.targetLanguage === 'en') this.stats.viToEn++; else this.stats.enToVi++; }
    pushBounded(this.stats.finalLatency, s.latencyMs);
    this._emitSeg(s);
    this._advanceLegacy();
    this._resolveSeg(s, null);
    this._emitStats();
    this._checkDrain();
  };
  Interpreter.prototype._advanceLegacy = function () {
    while (this.legacyIdx < this.segs.length) {
      var s = this.segs[this.legacyIdx];
      if (!s.done) break;
      this.legacyIdx++;
      if (s.state === 'final') this.emit('translated', this.legacyItem(s));
    }
  };
  Interpreter.prototype._resolveSeg = function (s, err) {
    var w = this.segWaiters[s.id];
    if (!w) return;
    delete this.segWaiters[s.id];
    w.forEach(function (fn) { fn(err, s); });
  };
  Interpreter.prototype.translateText = function (text) {
    var self = this, s = this._newSeg();
    s.source = s.finalBuf = collapse(text); s.sourceFinal = true; s.rev = 1; s.finalAt = this.now();
    var p = new Promise(function (resolve, reject) {
      (self.segWaiters[s.id] = self.segWaiters[s.id] || []).push(function (err) { if (err) reject(err); else resolve(self.legacyItem(s)); });
    });
    this._dispatchFinal(s);
    if (s.state === 'skipped' || s.state === 'removed') this._resolveSeg(s, null);
    return p;
  };
  Interpreter.prototype.retry = function (id) {
    var s = this.byId[id];
    if (!s || s.state !== 'failed' || this.closed) return false;
    if (this.fatal) return false;
    s.state = 'translating'; s.error = ''; s.done = false; this.stats.failed = Math.max(0, this.stats.failed - 1);
    this._emitSeg(s); this._enqueueFinal(s);
    return true;
  };
  Interpreter.prototype.pendingFinals = function () {
    var n = this.finalQueue.length;
    for (var k in this.inflight) if (this.inflight[k].kind === 'final' || this.inflight[k].promote) n++;
    return n;
  };
  Interpreter.prototype._checkDrain = function () {
    if (!this.draining || this.pendingFinals() > 0) return;
    var w = this.drainWaiters.splice(0);
    w.forEach(function (fn) { fn(); });
  };
  Interpreter.prototype.drain = function (timeoutMs) {
    var self = this;
    this.draining = true;
    this.draftJob = null;
    this.segs.forEach(function (s) { self._clearTimers(s); if (s.inflightDraft && !s.inflightDraft.promote) self._abortJob(s.inflightDraft); });
    this.pump();
    return new Promise(function (resolve) {
      var done = false, timer = null;
      function finish() {
        if (done) return; done = true;
        if (timer) self.clock.clearTimeout(timer);
        self.closed = true; self.generation++;
        if (self.pumpTimer) { self.clock.clearTimeout(self.pumpTimer); self.pumpTimer = null; }
        for (var k in self.inflight) self._abortJob(self.inflight[k]);
        self.finalQueue.splice(0);
        self.segs.forEach(function (s) {
          if (s.done || !s.sourceFinal) return;
          if (s.draft) self._applyFinal(s, s.draft, 'draft-fallback');
          else self._fail(s, tx('lc.ended_early'));
        });
        self._emitStats(true);
        resolve();
      }
      self.drainWaiters.push(finish);
      timer = self.clock.setTimeout(finish, Math.max(0, timeoutMs || 0));
      self._checkDrain();
    });
  };
  Interpreter.prototype.items = function () {
    var out = [];
    for (var i = 0; i < this.segs.length; i++) {
      var s = this.segs[i];
      if (s.state === 'final' && s.translation) out.push(this.legacyItem(s));
    }
    return out;
  };
  Interpreter.prototype.publicStats = function () {
    var st = this.stats, total = st.draftRequests + st.finalRequests;
    return { requests: total, draftRequests: st.draftRequests, finalRequests: st.finalRequests, ok: st.ok, errors: st.errorCount,
      errorKinds: st.errors, errorRate: total ? Math.round(st.errorCount / total * 1000) / 10 : 0, retries: st.retries,
      promotedDrafts: st.promotedDrafts, cacheHits: st.cacheHits, skipped: st.skipped, passthrough: st.passthrough, enToVi: st.enToVi, viToEn: st.viToEn,
      duplicates: st.duplicates, staleDiscarded: st.staleDiscarded, lateDrafts: st.lateDrafts, draftsDropped: st.draftsDropped,
      softCommits: st.softCommits, tokensIn: st.tokensIn, tokensOut: st.tokensOut, tokensThought: st.tokensThought,
      finals: st.finals, failed: st.failed, avgFinalLatencyMs: avg(st.finalLatency), p90FinalLatencyMs: pct(st.finalLatency, 0.9),
      avgDraftLatencyMs: avg(st.draftLatency), avgApiMs: avg(st.apiMs), rotations: st.rotations, reconnects: st.reconnects,
      audioSentSec: Math.round(st.audioSentMs / 100) / 10, audioGatedSec: Math.round(st.audioGatedMs / 100) / 10, streamEnds: st.streamEnds,
      queue: this.finalQueue.length + (this.draftJob ? 1 : 0), active: this.active };
  };
  Interpreter.prototype._emitStats = function (force) {
    var self = this;
    if (force) { if (this.statsTimer) { this.clock.clearTimeout(this.statsTimer); this.statsTimer = null; } this.emit('stats', this.publicStats()); return; }
    if (this.statsTimer) return;
    this.statsTimer = this.clock.setTimeout(function () { self.statsTimer = null; self.emit('stats', self.publicStats()); }, 400);
  };

  function Transcriber(opts) {
    this.opts = opts || {};
    this.models = Object.assign({ live: LIVE_MODEL, batch: BATCH_MODEL, translation: TRANSLATION_MODEL, postcheck: false }, this.opts.models || {});
    this.tuning = Object.assign({}, DEFAULT_TUNING, (this.models && this.models.tuning) || {}, this.opts.tuning || {});
    this.clock = this.opts.clock || REALCLOCK;
    this.keys = []; this.keyIndex = 0; this.keyPool = new KeyPool(this.clock);
    this.ws = null; this.sock = null; this.socks = []; this.stream = null; this.ctx = null;
    this.processor = null; this.source = null; this.mute = null; this.state = 'idle'; this.partial = ''; this.finalText = ''; this.lastFinalAt = 0;
    this.pending = ''; this.seq = 0; this.segments = []; this.audioChunks = []; this.audioBytes = 0; this.lastBatchAt = 0;
    this.translationQueue = Promise.resolve(); this.closedByUser = false; this.reconnects = 0; this.reconnectTimer = null; this.connecting = false;
    this.lastServerError = ''; this.quotaBlockedUntil = 0; this.on = this.opts.on || {};
    this.sessionId = 'v12-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    this.sessionStarted = false; this.rotating = false; this.rotateTimer = null; this.paused = false; this.pauseTimer = null; this.pausedDisconnected = false;
    this.sendBuf = []; this.sendBufBytes = 0; this.backlog = []; this.backlogBytes = 0; this.preroll = []; this.prerollBytes = 0;
    this.vad = { speaking: false, loudMs: 0, speechMs: 0, silenceMs: 0, noise: 0.003, gated: false, endSent: true, lastSentAt: 0, lastLevelAt: 0, lastSpeechAt: 0 };
    this.legacyUtt = newUtterance();
    this.savedSeqs = {}; this.savedTotal = 0; this.saveChain = Promise.resolve(); this.autosave = null; this.autosaveBusy = false;
    var self = this;
    this.interp = new Interpreter({
      clock: this.clock, keyPool: this.keyPool, models: this.models, tuning: this.tuning, support: this.opts.supportLang,
      fetch: function (url, init) { var f = self.opts.fetch || global.fetch; return f.call(global, url, init); },
      emit: function () {
        var args = [].slice.call(arguments);
        if (args[0] === 'segment' && args[1] && args[1].state === 'final') self._afterFinal();
        self.emit.apply(self, args);
      }
    });
  }
  Transcriber.prototype.emit = function (name) {
    var args = [].slice.call(arguments, 1);
    if (name === 'diagnostic' && global.console && console.info && !this.opts.quiet) console.info('[V12Translator diagnostic]', args[0]);
    var fn = this.on[name];
    if (fn) try { fn.apply(null, args); } catch (e) { if (global.console) console.error('[V12Translator]', e); }
  };
  Transcriber.prototype.stats = function () { return this.interp.publicStats(); };
  Transcriber.prototype._setConn = function (state, extra) { this.connState = state; this.emit('connection', Object.assign({ state: state }, extra || {})); };
  Transcriber.prototype._ensureKeys = function () {
    if (!this.keys.length) {
      var seen = {};
      this.keys = (this.opts.getKeys ? this.opts.getKeys() : []).map(function (k) { return String(k || '').trim(); })
        .filter(function (k) { if (!k || seen[k]) return false; seen[k] = 1; return true; });
      this.keyPool.setKeys(this.keys);
    }
  };
  Transcriber.prototype._preflight = function () {
    this._ensureKeys();
    if (!this.keys.length) throw new Error(tx('lc.no_key'));
    if (this.clock.now() < this.quotaBlockedUntil) throw new Error(tx('lc.cooling', { n: Math.ceil((this.quotaBlockedUntil - this.clock.now()) / 1000) }));
    if (this.connecting) throw new Error(tx('lc.connecting'));
    if (global.__V12_TRANSLATOR_ACTIVE__ && global.__V12_TRANSLATOR_ACTIVE__ !== this) throw new Error(tx('lc.other_running'));
  };
  Transcriber.prototype.connect = async function () {
    this._preflight();
    global.__V12_TRANSLATOR_ACTIVE__ = this;
    this.connecting = true; this.lastServerError = ''; this.closedByUser = false;
    if (this.state === 'idle') this.state = 'connecting';
    this._setConn('connecting');
    var tried = {}, lastErr = null;
    try {
      for (var attempt = 0; attempt < Math.max(1, this.keys.length); attempt++) {
        var pick = this.keyPool.pick();
        if (!pick || tried[pick.index]) break;
        tried[pick.index] = 1; this.keyIndex = pick.index;
        try {
          var sock = await this._openSocket(pick.index);
          this.connecting = false;
          if (this.closedByUser) { this._closeSock(sock, 1000, 'stopped'); return; }
          this._activate(sock);
          this.reconnects = 0; this.sessionStarted = true; this.state = 'live';
          this.emit('status', 'live');
          return;
        } catch (e) {
          lastErr = e;
          var kind = e && e.kind;
          if (kind === 'quota') this.keyPool.cool(pick.index, 60000);
          else if (kind === 'auth') this.keyPool.kill(pick.index);
          else break;
          if (this.keys.length < 2) break;
        }
      }
      throw lastErr || new Error(tx('lc.asr_connect'));
    } catch (e) {
      this.connecting = false;
      if (e && e.kind === 'quota') this.quotaBlockedUntil = this.clock.now() + 60000;
      if (!this.sessionStarted && global.__V12_TRANSLATOR_ACTIVE__ === this) global.__V12_TRANSLATOR_ACTIVE__ = null;
      if (!this.sessionStarted) this.state = 'idle';
      this._setConn('failed', { error: String(e && e.message || e) });
      throw e;
    }
  };
  Transcriber.prototype._openSocket = function (keyIndex) {
    var self = this, clock = this.clock, WS = this.opts.WebSocket || global.WebSocket;
    var model = String(this.models.live || LIVE_MODEL).trim().replace(/^models\//, '');
    var sock = { ws: null, keyIndex: keyIndex, model: model, ready: false, retiring: false, utt: newUtterance(), inbound: Promise.resolve(), openedAt: 0 };
    return new Promise(function (resolve, reject) {
      var settled = false, setupSent = false, firstFrame = '', socketError = '', timer, ws;
      function diag() {
        return ' [model=' + model + '; endpoint=generativelanguage.googleapis.com Live BidiGenerateContent; opened=' + (sock.openedAt ? 'yes' : 'no') + '; setupSent=' + (setupSent ? 'yes' : 'no') + '; readyState=' + (ws ? ws.readyState : 'n/a') + '; firstFrame=' + (firstFrame || 'none') + '; lastServerError=' + (self.lastServerError || 'none') + '; socketError=' + (socketError || 'none') + ']';
      }
      function finishError(error, kind) {
        if (settled) return;
        settled = true; clock.clearTimeout(timer);
        var message = error instanceof Error ? error.message : String(error || 'Gemini Transcribe Live setup failed');
        var cls = classifyError(0, message + ' ' + (self.lastServerError || ''));
        kind = kind || cls.kind;
        if (kind === 'quota') message = quotaMessage(self.lastServerError || message);
        self.emit('diagnostic', { stage: 'setup_failed', model: model, endpoint: WS_URL, opened: !!sock.openedAt, setupSent: setupSent, firstFrame: firstFrame, lastServerError: self.lastServerError, socketError: socketError });
        var err = new Error(message); err.kind = kind;
        try { ws && ws.close(); } catch (e) {}
        reject(err);
      }
      function finishReady() {
        if (settled) return;
        settled = true; clock.clearTimeout(timer); sock.ready = true;
        self.emit('diagnostic', { stage: 'setup_complete', model: model, endpoint: WS_URL, elapsedMs: clock.now() - sock.openedAt });
        resolve(sock);
      }
      try {
        ws = new WS(WS_URL + '?key=' + encodeURIComponent(self.keys[keyIndex]));
        ws.binaryType = 'arraybuffer';
        sock.ws = ws;
        self.socks.push(sock);
      } catch (e) {
        finishError(new Error(tx('lc.ws_create', { msg: e.message || e })));
        return;
      }
      timer = clock.setTimeout(function () {
        var elapsed = sock.openedAt ? clock.now() - sock.openedAt : 0;
        var reason = tx('lc.asr_timeout');
        if (!sock.openedAt) reason += ' ' + tx('lc.asr_handshake');
        else if (!setupSent) reason += ' ' + tx('lc.asr_nosetup');
        else if (self.lastServerError) reason += ' ' + tx('lc.asr_server', { err: self.lastServerError });
        else reason += ' ' + tx('lc.asr_noframe');
        finishError(new Error(reason + ' ' + tx('lc.asr_elapsed', { n: elapsed }) + diag()), 'timeout');
      }, 30000);
      ws.onopen = function () {
        sock.openedAt = clock.now();
        try {
          var langs = self.models.source_languages;
          if (typeof langs === 'string') langs = langs.split(',');
          langs = (Array.isArray(langs) ? langs : []).map(function (x) { return String(x).trim(); }).filter(Boolean);
          var iat = { languageCodes: langs };
          var mode = String(self.models.transcribe_mode || '').trim().toUpperCase();
          if (mode === 'SMART' || mode === 'VERBATIM') iat.mode = mode;
          var vocab = Array.isArray(self.models.custom_vocabulary) ? self.models.custom_vocabulary.slice(0, 100) : [];
          if (vocab.length) iat.customVocabulary = vocab;
          ws.send(JSON.stringify({ setup: { model: 'models/' + model, generationConfig: { responseModalities: ['TEXT'] }, inputAudioTranscription: iat } }));
          setupSent = true;
          self.emit('diagnostic', { stage: 'setup_sent', model: model, endpoint: WS_URL });
        } catch (e) {
          finishError(new Error(tx('lc.asr_send', { msg: e.message || e }) + diag()));
        }
      };
      async function decodeFrame(raw) {
        if (typeof raw === 'string') return raw;
        if (raw instanceof ArrayBuffer) return new TextDecoder('utf-8').decode(new Uint8Array(raw));
        if (ArrayBuffer.isView && ArrayBuffer.isView(raw)) return new TextDecoder('utf-8').decode(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
        if (raw && typeof raw.text === 'function') return await raw.text();
        return '';
      }
      function handle(msg) {
        if (!msg || typeof msg !== 'object') return;
        if (!firstFrame) firstFrame = Object.keys(msg).slice(0, 8).join(',') || 'empty_json';
        if (msg.setupComplete || msg.setup_complete) { finishReady(); return; }
        if (msg.error) {
          var detail = msg.error.message || msg.error.status || JSON.stringify(msg.error);
          self.lastServerError = String(detail);
          if (!settled) {
            finishError(new Error(tx('lc.rejected', { detail: detail }) + diag()), classifyError(msg.error.code || 0, detail, msg.error.status).kind);
            try { ws.close(1008, 'setup rejected'); } catch (e) {}
          }
          return;
        }
        if (msg.goAway || msg.go_away) { self.emit('diagnostic', { stage: 'go_away', timeLeft: (msg.goAway || msg.go_away).timeLeft || '' }); if (sock === self.sock) self._rotate('goAway'); }
        self._onServerContent(sock, msg.serverContent || msg.server_content);
      }
      ws.onmessage = function (ev) {
        sock.inbound = sock.inbound.then(async function () {
          var raw = ev && ev.data, text = '';
          try { text = await decodeFrame(raw); } catch (e) { self.emit('diagnostic', { stage: 'frame_decode_error', model: model, error: String(e && e.message || e) }); return; }
          if (!text) {
            if (!firstFrame) firstFrame = 'unsupported_frame_type';
            self.emit('diagnostic', { stage: 'unsupported_server_frame', model: model, frameType: raw && raw.constructor ? raw.constructor.name : typeof raw, byteLength: raw && raw.byteLength || raw && raw.size || 0 });
            return;
          }
          var msg;
          try { msg = JSON.parse(text); } catch (e) {
            if (!firstFrame) firstFrame = 'non_json_frame';
            self.emit('diagnostic', { stage: 'non_json_server_frame', model: model, byteLength: text.length, preview: text.slice(0, 160) });
            return;
          }
          handle(msg);
        }).catch(function (e) { self.emit('diagnostic', { stage: 'message_handler_error', model: model, error: String(e && e.message || e) }); });
      };
      ws.onerror = function (ev) {
        socketError = (ev && ev.message) || 'WebSocket error event (browser hides transport details)';
        self.emit('diagnostic', { stage: 'socket_error', model: model, opened: !!sock.openedAt, setupSent: setupSent, error: socketError });
      };
      ws.onclose = function (ev) {
        ev = ev || {};
        sock.closed = true;
        var i = self.socks.indexOf(sock); if (i >= 0) self.socks.splice(i, 1);
        if (!settled) {
          var closeInfo = tx('lc.closed_early', { code: ev.code || 'unknown', reason: ev.reason || 'none', clean: ev.wasClean === true ? 'yes' : 'no' }) + diag();
          finishError(new Error((self.lastServerError ? tx('lc.server_error', { err: self.lastServerError }) + ' ' : '') + closeInfo));
          return;
        }
        if (sock === self.sock && !self.closedByUser && !sock.retiring) self._onSocketLost(sock, ev);
      };
    });
  };
  Transcriber.prototype._onServerContent = function (sock, sc) {
    if (!sc) return;
    var interim = sc.interimInputTranscription || sc.interim_input_transcription;
    var fin = sc.inputTranscription || sc.input_transcription;
    if (fin && fin.text != null && fin.finished === false) { interim = { text: fin.text }; fin = null; }
    if (interim && interim.text != null && !sock.retiring) this._onInterim(sock, String(interim.text));
    if (fin && fin.text != null) this._onFinal(sock, String(fin.text));
  };
  Transcriber.prototype._displayOpen = function () { return this.interp.open ? this.interp.open.source : ''; };
  Transcriber.prototype._onInterim = function (sock, raw) {
    if (this.closedByUser && this.state !== 'stopping') return;
    var u = sock.utt;
    if (!collapse(raw)) return;
    var merged;
    var looksDelta = u.interim && /^\s/.test(raw) && norm(raw).indexOf(norm(u.interim).split(' ')[0]) !== 0;
    if (u.mode === 'delta' || looksDelta) {
      if (looksDelta && ++u.deltaVotes >= 2) u.mode = 'delta';
      merged = u.interim + raw;
    } else merged = raw;
    u.interim = collapse(merged);
    this.partial = u.interim;
    this.interp.updateInterim(u, u.interim);
    this.emit('partial', this._displayOpen() || u.interim);
  };
  Transcriber.prototype._onFinal = function (sock, raw) {
    var text = collapse(raw);
    if (!text) return;
    var now = this.clock.now();
    if (norm(text) === norm(this.finalText) && now - this.lastFinalAt < 1800) { this.interp.stats.duplicates++; return; }
    this.finalText = text; this.lastFinalAt = now;
    this.acceptFinal(text, sock.utt);
    this.partial = '';
    this.emit('partial', this._displayOpen());
  };
  Transcriber.prototype.acceptFinal = function (text, utt) {
    text = collapse(text);
    if (!text) return;
    var seg = this.interp.addFinal(utt || this.legacyUtt, text);
    this.seq = this.interp.nextSeq;
    this.emit('source', text, seg ? seg.seq : this.seq);
  };
  Transcriber.prototype.translate = function (text) {
    this._ensureKeys();
    if (!this.keys.length) return Promise.reject(new Error(tx('lc.no_key_translate')));
    return this.interp.translateText(text);
  };
  Transcriber.prototype.retrySegment = function (id) { return this.interp.retry(id); };
  Transcriber.prototype._activate = function (sock) {
    var self = this;
    this.sock = sock; this.ws = sock.ws; sock.readyAt = this.clock.now();
    this._setConn('live', { rotations: this.interp.stats.rotations });
    if (this.rotateTimer) this.clock.clearTimeout(this.rotateTimer);
    this.rotateTimer = this.clock.setTimeout(function () { self.rotateTimer = null; self._rotate('time'); }, this.tuning.rotateMs);
    this._flushBacklog();
  };
  Transcriber.prototype._closeSock = function (sock, code, reason) {
    if (!sock) return;
    sock.retiring = true;
    try { if (sock.ws && sock.ws.readyState <= 1) sock.ws.close(code || 1000, reason || 'close'); } catch (e) {}
  };
  Transcriber.prototype._retire = function (sock, why) {
    var self = this;
    if (!sock || sock.retiring) return;
    if (sock === this.sock) this._flushSend();
    sock.retiring = true;
    this._sendStreamEnd(sock);
    this.clock.setTimeout(function () { self._closeSock(sock, 1000, why || 'rotate'); }, this.tuning.retireGraceMs);
  };
  Transcriber.prototype._rotate = function (reason) {
    var self = this, sock = this.sock;
    if (this.rotating || this.closedByUser || !sock || this.paused) return;
    if (reason === 'time' && this.vad.speaking && this.clock.now() - sock.readyAt < this.tuning.rotateMs + this.tuning.rotateSpeechWaitMs) {
      this.rotateTimer = this.clock.setTimeout(function () { self.rotateTimer = null; self._rotate('time'); }, 500);
      return;
    }
    var pick = this.keyPool.pick();
    if (!pick) return;
    this.rotating = true;
    this.emit('diagnostic', { stage: 'rotate_start', reason: reason });
    this._openSocket(pick.index).then(function (fresh) {
      self.rotating = false;
      if (self.closedByUser) { self._closeSock(fresh, 1000, 'stopped'); return; }
      var old = self.sock;
      if (old && old !== fresh) self._retire(old, 'rotate');
      self.keyIndex = pick.index;
      self._activate(fresh);
      self.interp.stats.rotations++;
      if (self.state !== 'live' && !self.paused) { self.state = 'live'; self.emit('status', 'live'); }
      self.emit('diagnostic', { stage: 'rotate_done', reason: reason });
    }, function (e) {
      self.rotating = false;
      self.emit('diagnostic', { stage: 'rotate_failed', reason: reason, error: String(e && e.message || e) });
      if (e && e.kind === 'quota' && self.sock && !self.closedByUser) {
        var old = self.sock; self.sock = null; self.ws = null;
        self._retire(old, 'rotate-fallback');
        self.interp.stats.rotations++;
        self.reconnectTimer = self.clock.setTimeout(function () {
          self.reconnectTimer = null;
          self._reconnectOnce().catch(function () { self.scheduleReconnect(); });
        }, self.tuning.retireGraceMs + 500);
        return;
      }
      if (self.sock && !self.closedByUser) self.rotateTimer = self.clock.setTimeout(function () { self.rotateTimer = null; self._rotate('retry'); }, 5000);
      else if (!self.closedByUser) self.scheduleReconnect();
    });
  };
  Transcriber.prototype._onSocketLost = function (sock, ev) {
    if (this.sock !== sock) return;
    this.sock = null; this.ws = null;
    if (this.rotateTimer) { this.clock.clearTimeout(this.rotateTimer); this.rotateTimer = null; }
    var reason = String(this.lastServerError || ev.reason || '');
    this.state = 'disconnected';
    this.emit('status', 'disconnected', ev.code);
    this._setConn('lost', { code: ev.code, reason: reason });
    if (this.rotating) return;
    var cls = classifyError(0, reason);
    if (cls.kind === 'quota') {
      this.keyPool.cool(sock.keyIndex, 60000);
      this.emit('error', new Error(quotaMessage(reason)));
      var p = this.keyPool.pick();
      this.scheduleReconnect(p && p.waitMs === 0 ? 300 : jitter(60000));
      return;
    }
    if (cls.kind === 'auth') {
      this.keyPool.kill(sock.keyIndex);
      if (!this.keyPool.alive()) { this.emit('error', new Error(quotaMessage(reason))); this.state = 'disconnected'; return; }
      this.scheduleReconnect(300);
      return;
    }
    if (ev.code === 1011) this.emit('diagnostic', { stage: 'server_internal_close', code: 1011, reason: reason });
    this.scheduleReconnect(ev.code === 1000 ? 0 : null);
  };
  Transcriber.prototype.scheduleReconnect = function (delay) {
    var self = this;
    if (this.closedByUser || this.reconnectTimer || this.pausedDisconnected) return;
    if (this.reconnects >= this.tuning.maxReconnects) {
      this.state = 'disconnected';
      this._setConn('failed');
      this.emit('error', new Error(tx('lc.reconnects', { n: this.tuning.maxReconnects })));
      return;
    }
    var n = this.reconnects++;
    this.interp.stats.reconnects++;
    var wait = delay != null ? delay : backoffMs(n, 1000);
    this.state = 'reconnecting';
    this.emit('status', 'reconnecting');
    this._setConn('reconnecting', { attempt: n + 1, delayMs: wait });
    this.reconnectTimer = this.clock.setTimeout(function () {
      self.reconnectTimer = null;
      self._reconnectOnce().catch(function (e) {
        self.emit('diagnostic', { stage: 'reconnect_failed', error: String(e && e.message || e) });
        if (e && e.kind === 'quota') self.keyPool.cool(self.keyIndex, 60000);
        if (e && e.kind === 'auth') self.keyPool.kill(self.keyIndex);
        if (e && e.kind === 'auth' && !self.keyPool.alive()) { self.state = 'disconnected'; self.emit('error', e); return; }
        self.scheduleReconnect();
      });
    }, Math.max(0, wait));
  };
  Transcriber.prototype._reconnectOnce = async function () {
    if (this.closedByUser) return;
    var pick = this.keyPool.pick();
    if (!pick) throw Object.assign(new Error(tx('lc.no_key_left')), { kind: 'auth' });
    if (pick.waitMs > 0) { var self = this; await new Promise(function (r) { self.clock.setTimeout(r, pick.waitMs); }); }
    this.keyIndex = pick.index;
    var sock = await this._openSocket(pick.index);
    if (this.closedByUser) { this._closeSock(sock, 1000, 'stopped'); return; }
    this._activate(sock);
    this.reconnects = 0;
    if (!this.paused) { this.state = 'live'; this.emit('status', 'live'); }
  };

  Transcriber.prototype.sendPcm = function (pcm) {
    if (this.closedByUser || this.paused) return;
    if (this.state === 'idle' || this.state === 'ended' || this.state === 'stopping') return;
    var bytes = toBytes(pcm);
    if (!bytes || bytes.length < 2) return;
    if (this.models.postcheck === true || this.models.postcheck === 'true') { this.audioChunks.push(bytes); this.audioBytes += bytes.length; }
    var ms = bytes.length / BYTES_PER_MS, level = pcmRms(bytes), now = this.clock.now(), v = this.vad, t = this.tuning;
    if (now - v.lastLevelAt >= 100) { v.lastLevelAt = now; this.emit('level', Math.min(1, level * 6), v.speaking); }
    var thr = Math.max(t.vadMinRms, v.noise * t.vadNoiseRatio);
    if (level > thr) {
      v.loudMs += ms; v.silenceMs = 0;
      if (!v.speaking && v.loudMs >= 60) { v.speaking = true; v.speechMs = 0; v.endSent = false; }
    } else {
      v.loudMs = 0; v.silenceMs += ms;
      if (!v.speaking) v.noise = Math.min(0.05, v.noise * 0.97 + level * 0.03);
    }
    if (v.speaking) { v.speechMs += ms; v.lastSpeechAt = now; }
    var gateOn = t.silenceGate && t.clientVad;
    if (v.gated) {
      if (v.speaking || v.loudMs > 0) {
        if (v.speaking) { v.gated = false; this._forwardPreroll(); }
        else { this._pushPreroll(bytes); return; }
      } else {
        if (now - v.lastSentAt >= t.keepaliveMs) { this._forward(bytes); this._flushSend(); return; }
        this.interp.stats.audioGatedMs += ms;
        this._pushPreroll(bytes);
        return;
      }
    }
    this._forward(bytes);
    if (v.speaking && v.silenceMs >= t.vadSilenceMs) {
      v.speaking = false;
      if (t.clientVad && !v.endSent && v.speechMs >= t.vadMinSpeechMs) { this._flushSend(); this._sendStreamEnd(); v.endSent = true; }
    }
    if (gateOn && !v.speaking && v.silenceMs >= t.gateAfterMs) { this._flushSend(); v.gated = true; this.preroll = []; this.prerollBytes = 0; }
    if (this.models.postcheck === true && this.audioBytes >= RATE * 2 * 20 && now - this.lastBatchAt > 15000) { this.lastBatchAt = now; this.postCheck(); }
  };
  Transcriber.prototype._pushPreroll = function (bytes) {
    this.preroll.push(bytes); this.prerollBytes += bytes.length;
    var cap = this.tuning.prerollMs * BYTES_PER_MS;
    while (this.prerollBytes > cap && this.preroll.length > 1) this.prerollBytes -= this.preroll.shift().length;
  };
  Transcriber.prototype._forwardPreroll = function () {
    var list = this.preroll; this.preroll = []; this.prerollBytes = 0;
    for (var i = 0; i < list.length; i++) this._forward(list[i]);
  };
  Transcriber.prototype._forward = function (bytes) {
    var ws = this.sock && this.sock.ws;
    if (!ws || ws.readyState !== 1 || this.sock.retiring) {
      this.backlog.push(bytes); this.backlogBytes += bytes.length;
      var cap = this.tuning.backlogMs * BYTES_PER_MS;
      while (this.backlogBytes > cap && this.backlog.length > 1) this.backlogBytes -= this.backlog.shift().length;
      return;
    }
    this.sendBuf.push(bytes); this.sendBufBytes += bytes.length;
    if (this.sendBufBytes >= this.tuning.sendChunkMs * BYTES_PER_MS) this._flushSend();
  };
  Transcriber.prototype._flushSend = function () {
    if (!this.sendBufBytes) return;
    var ws = this.sock && this.sock.ws;
    var data = concatBytes(this.sendBuf, this.sendBufBytes);
    this.sendBuf = []; this.sendBufBytes = 0;
    if (!ws || ws.readyState !== 1) { this.backlog.push(data); this.backlogBytes += data.length; return; }
    try {
      ws.send(JSON.stringify({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: b64(data) } } }));
      this.vad.lastSentAt = this.clock.now();
      this.interp.stats.audioSentMs += data.length / BYTES_PER_MS;
    } catch (e) { this.emit('diagnostic', { stage: 'send_failed', error: String(e && e.message || e) }); }
  };
  Transcriber.prototype._flushBacklog = function () {
    if (!this.backlogBytes) return;
    var list = this.backlog; this.backlog = []; this.backlogBytes = 0;
    var chunk = [], size = 0, max = 100 * BYTES_PER_MS;
    for (var i = 0; i < list.length; i++) {
      chunk.push(list[i]); size += list[i].length;
      if (size >= max) { this.sendBuf = chunk; this.sendBufBytes = size; this._flushSend(); chunk = []; size = 0; }
    }
    if (size) { this.sendBuf = chunk; this.sendBufBytes = size; this._flushSend(); }
    this.emit('diagnostic', { stage: 'backlog_flushed', chunks: list.length });
  };
  Transcriber.prototype._sendStreamEnd = function (sock) {
    sock = sock || this.sock;
    var ws = sock && sock.ws;
    if (!ws || ws.readyState !== 1) return;
    try { ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })); this.interp.stats.streamEnds++; } catch (e) {}
  };
  function micErrorMessage(e) {
    var name = e && e.name || '';
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return tx('tl.e_mic_denied');
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return tx('tl.e_mic_missing');
    if (name === 'NotReadableError' || name === 'TrackStartError') return tx('tl.e_mic_busy');
    return tx('tl.e_mic_open');
  }
  Transcriber.prototype.openMic = async function () {
    var Ctx = global.AudioContext || global.webkitAudioContext;
    if (!Ctx) throw new Error(tx('lc.no_audioctx'));
    if (!global.navigator || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error(tx('tl.e_no_record'));
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) { this.emit('mic', 'denied'); throw new Error(micErrorMessage(e)); }
    this.ctx = new Ctx();
    try { await this.ctx.resume(); } catch (e) {}
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.processor = this.ctx.createScriptProcessor(2048, 1, 1);
    this.mute = this.ctx.createGain(); this.mute.gain.value = 0;
    var self = this;
    this.processor.onaudioprocess = function (e) {
      if (self.closedByUser || self.paused) return;
      var input = e.inputBuffer.getChannelData(0), rate = self.ctx.sampleRate, ratio = rate / RATE, len = Math.floor(input.length / ratio), out = new Int16Array(len);
      for (var i = 0; i < len; i++) {
        var a = Math.floor(i * ratio), b = Math.min(Math.floor((i + 1) * ratio), input.length), sum = 0, n = 0;
        for (var j = a; j < b; j++) { sum += input[j]; n++; }
        var v = n ? sum / n : 0; v = Math.max(-1, Math.min(1, v)); out[i] = v < 0 ? v * 32768 : v * 32767;
      }
      self.sendPcm(new Uint8Array(out.buffer));
    };
    this.source.connect(this.processor); this.processor.connect(this.mute); this.mute.connect(this.ctx.destination);
    this.emit('mic', 'on');
  };
  Transcriber.prototype._closeMic = async function () {
    try {
      if (this.processor) { this.processor.onaudioprocess = null; this.processor.disconnect(); }
      if (this.source) this.source.disconnect();
      if (this.mute) this.mute.disconnect();
      if (this.stream) this.stream.getTracks().forEach(function (t) { t.stop(); });
      if (this.ctx) await this.ctx.close();
    } catch (e) {}
    this.processor = this.source = this.mute = this.stream = this.ctx = null;
    this.emit('mic', 'off');
  };
  Transcriber.prototype.start = async function () {
    this._preflight();
    this.state = 'connecting'; this.closedByUser = false;
    global.__V12_TRANSLATOR_ACTIVE__ = this;
    try { await this.openMic(); }
    catch (e) { this.state = 'idle'; if (global.__V12_TRANSLATOR_ACTIVE__ === this) global.__V12_TRANSLATOR_ACTIVE__ = null; await this._closeMic(); throw e; }
    try { await this.connect(); this.emit('status', 'live'); }
    catch (e) { await this.stop(); throw e; }
  };
  Transcriber.prototype.startFromFrames = async function () { await this.connect(); this.emit('status', 'live'); };
  Transcriber.prototype.pause = function () {
    var self = this;
    if (this.paused || this.closedByUser || !this.sessionStarted) return;
    this.paused = true;
    this._flushSend(); this._sendStreamEnd();
    this.vad.speaking = false; this.vad.gated = false; this.preroll = []; this.prerollBytes = 0;
    this.state = 'paused'; this.emit('status', 'paused');
    this.pauseTimer = this.clock.setTimeout(function () {
      self.pauseTimer = null;
      if (!self.paused || !self.sock) return;
      var s = self.sock; self.sock = null; self.ws = null; self.pausedDisconnected = true;
      if (self.rotateTimer) { self.clock.clearTimeout(self.rotateTimer); self.rotateTimer = null; }
      self._retire(s, 'paused');
      self._setConn('paused');
    }, this.tuning.pauseDisconnectMs);
  };
  Transcriber.prototype.resume = async function () {
    if (!this.paused || this.closedByUser) return;
    this.paused = false;
    if (this.pauseTimer) { this.clock.clearTimeout(this.pauseTimer); this.pauseTimer = null; }
    if (this.pausedDisconnected || !this.sock) {
      this.pausedDisconnected = false;
      this.state = 'reconnecting'; this.emit('status', 'reconnecting');
      try { await this._reconnectOnce(); } catch (e) { this.scheduleReconnect(); }
      return;
    }
    this.state = 'live'; this.emit('status', 'live');
  };
  Transcriber.prototype.postCheck = async function () {
    if (!this.audioChunks.length || this.models.postcheck !== true) { this.audioChunks = []; this.audioBytes = 0; return; }
    var chunks = this.audioChunks.splice(0), bytes = this.audioBytes; this.audioBytes = 0;
    try {
      var wav = pcmToWav(chunks), key = this.keys[this.keyIndex];
      var batchUrl = API_BASE + (this.models.batch || BATCH_MODEL) + ':generateContent?key=' + encodeURIComponent(key);
      var f = this.opts.fetch || global.fetch;
      var res = await pacedFetch(function () { return f.call(global, batchUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: 'audio/wav', data: wav } }, { text: 'Transcribe the speech verbatim. Preserve the original language. Return only the transcript.' }] }], generationConfig: { temperature: 0 } }) }); });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(quotaMessage((data.error && data.error.message) || ('Transcribe API HTTP ' + res.status)));
      var text = ((data.candidates || [])[0] && data.candidates[0].content && data.candidates[0].content.parts || []).map(function (p) { return p.text || ''; }).join('').trim();
      if (text) this.emit('postcheck', { text: text, audioBytes: bytes });
    } catch (e) { this.emit('postcheckError', e); }
  };
  Transcriber.prototype._waitFor = function (cond, maxMs) {
    var self = this, start = this.clock.now();
    return new Promise(function (resolve) {
      (function poll() {
        if (cond() || self.clock.now() - start >= maxMs) { resolve(); return; }
        self.clock.setTimeout(poll, 100);
      })();
    });
  };
  Transcriber.prototype.stop = async function () {
    if (this.state === 'ended' || this.stopping) return this.stopping;
    var self = this;
    this.stopping = (async function () {
      self.closedByUser = true;
      if (global.__V12_TRANSLATOR_ACTIVE__ === self) global.__V12_TRANSLATOR_ACTIVE__ = null;
      [self.reconnectTimer, self.rotateTimer, self.pauseTimer].forEach(function (t) { if (t) self.clock.clearTimeout(t); });
      self.reconnectTimer = self.rotateTimer = self.pauseTimer = null;
      self.state = 'stopping';
      await self._closeMic();
      var sock = self.sock, open = sock && sock.ws && sock.ws.readyState === 1;
      if (open) { self._flushSend(); self._sendStreamEnd(sock); }
      var recentSpeech = self.vad.lastSpeechAt && self.clock.now() - self.vad.lastSpeechAt < 3000;
      if (open && (self.interp.open || recentSpeech)) await self._waitFor(function () { return !self.interp.open && !self.vad.speaking; }, self.tuning.finalGraceMs);
      self.socks.slice().forEach(function (s) { self._closeSock(s, 1000, 'session end'); });
      self.sock = null; self.ws = null;
      self.interp.finishOpen();
      await self.interp.drain(self.tuning.drainTimeoutMs);
      self.segments = self.interp.items();
      await self.translationQueue.catch(function () {});
      await self.postCheck();
      self.state = 'ended'; self._setConn('ended');
      self.emit('stats', self.interp.publicStats());
      self.emit('status', 'ended');
    })();
    return this.stopping;
  };
  Transcriber.prototype._afterFinal = function () {
    this.segments = this.interp.items();
    var a = this.autosave;
    if (!a || this.autosaveBusy || this.closedByUser) return;
    var unsaved = this.segments.filter(function (x) { return !this.savedSeqs[x.seq]; }, this).length;
    if (!unsaved) return;
    if (unsaved < this.tuning.autosaveEvery && this.clock.now() - a.lastAt < this.tuning.autosaveMs) return;
    var self = this;
    this.autosaveBusy = true; a.lastAt = this.clock.now();
    this.save(a.initData, a.mode).then(function (d) { self.emit('autosaved', d); }, function (e) { self.emit('autosaveError', e); })
      .then(function () { self.autosaveBusy = false; });
  };
  Transcriber.prototype.enableAutosave = function (initData, mode) { this.autosave = { initData: initData || '', mode: mode || 'standalone', lastAt: this.clock.now() }; };
  Transcriber.prototype.save = function (initData, mode) {
    if (this.models.save_history === false) return Promise.resolve({ saved: 0, disabled: true });
    var self = this;
    var run = this.saveChain.then(async function () {
      var items = self.interp.items().filter(function (x) { return !self.savedSeqs[x.seq]; });
      if (!items.length) return { ok: true, saved: 0, total: self.savedTotal, session_id: self.sessionId };
      var f = self.opts.fetch || global.fetch, savedNow = 0, last = {};
      for (var i = 0; i < items.length; i += 300) {
        var batch = items.slice(i, i + 300);
        var body = { mode: mode || 'standalone', session_id: self.sessionId, segments: batch, stats: self.interp.publicStats() };
        var res = await f.call(global, '/api/vip/translator/history', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App-Session': initData || '' }, body: JSON.stringify(body) });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok || !data.ok) throw new Error(data.message || tx('tl.e_save'));
        batch.forEach(function (x) { self.savedSeqs[x.seq] = 1; });
        savedNow += data.saved || 0; last = data;
        if (data.session_id) self.sessionId = data.session_id;
        if (data.total != null) self.savedTotal = data.total;
      }
      return Object.assign({}, last, { saved: savedNow, total: self.savedTotal });
    });
    this.saveChain = run.catch(function () {});
    return run;
  };

  Transcriber.DEFAULT_TUNING = DEFAULT_TUNING;
  Transcriber.SYSTEM_PROMPT = SYSTEM_PROMPT;
  Transcriber._internals = { Interpreter: Interpreter, KeyPool: KeyPool, RateLimiter: RateLimiter, cleanTranslation: cleanTranslation, splitLong: splitLong,
    classifyError: classifyError, quotaMessage: quotaMessage, quotaKind: quotaKind, looksVietnamese: looksVietnamese, looksSupport: looksSupport, supportCode: supportCode, isFillerOnly: isFillerOnly, norm: norm, newUtterance: newUtterance, parseRetryDelayMs: parseRetryDelayMs };
  global.LiveTranscriber = Transcriber;
})(window);
