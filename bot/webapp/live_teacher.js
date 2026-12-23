(function (global) {
  'use strict';

  var WS_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
  var IN_RATE = 16000;
  var OUT_RATE = 24000;
  var PREROLL_SEC = 0.12;
  var OUTPUT_GAIN = 2.4;
  var CAPTURE_FRAMES = 1024;
  var MAX_RECONNECTS = 4;
  var END_TIMEOUT_MS = 30000;
  var SETUP_TIMEOUT_MS = 15000;

  function Lx(k, v) { return global.AppI18n.t(k, v); }
  var TOOL_TIMEOUT_MS = 8000;
  var END_REPORT_TIMEOUT_MS = 8000;
  var LEVEL_EVERY_MS = 90;
  var TRANSCRIPT_MAX_CHARS = 60000;
  var TRANSCRIPT_LINE_CHARS = 1200;
  var TRANSCRIPT_MAX_LINES = 400;
  var KEEPALIVE_MAX_BYTES = 60000;
  var ANALYSIS_POLL_MS = 4000;
  var ANALYSIS_POLL_MAX = 40;
  var SUMMARY_TOOLS = { complete_learning_session: 1, save_session_summary: 1 };

  function b64ToBytes(s) {
    var bin = atob(String(s || ''));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToB64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  function floatToPcm16(input) {
    var out = new Int16Array(input.length);
    for (var i = 0; i < input.length; i++) {
      var x = Math.max(-1, Math.min(1, input[i]));
      out[i] = x < 0 ? x * 32768 : x * 32767;
    }
    return new Uint8Array(out.buffer);
  }

  function downsample(input, fromRate, toRate) {
    if (fromRate === toRate || toRate > fromRate) return input;
    var ratio = fromRate / toRate;
    var len = Math.round(input.length / ratio);
    var out = new Float32Array(len);
    for (var i = 0; i < len; i++) {
      var start = Math.floor(i * ratio), end = Math.min(Math.floor((i + 1) * ratio), input.length);
      var sum = 0, count = 0;
      for (var j = start; j < end; j++) { sum += input[j]; count++; }
      out[i] = count ? sum / count : 0;
    }
    return out;
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  var LIVE_CLIENTS = [];

  var wakeLock = null, wakePending = false;
  function anyLiveActive() { for (var i = 0; i < LIVE_CLIENTS.length; i++) if (LIVE_CLIENTS[i] && LIVE_CLIENTS[i].active) return true; return false; }
  function syncWakeLock() {
    try {
      var nav = global.navigator;
      if (!nav || !nav.wakeLock) return;
      if (anyLiveActive()) {
        if (wakeLock || wakePending) return;
        wakePending = true;
        nav.wakeLock.request('screen').then(function (lock) {
          wakePending = false;
          wakeLock = lock;
          if (lock.addEventListener) lock.addEventListener('release', function () { if (wakeLock === lock) wakeLock = null; });
          if (!anyLiveActive()) syncWakeLock();
        }, function () { wakePending = false; });
      } else if (wakeLock) {
        var old = wakeLock;
        wakeLock = null;
        try { var r = old.release(); if (r && r.catch) r.catch(function () {}); } catch (e) {}
      }
    } catch (e) {}
  }
  try {
    if (global.document && global.document.addEventListener) global.document.addEventListener('visibilitychange', function () { if (global.document.visibilityState === 'visible') syncWakeLock(); });
  } catch (e) {}

  function parseDurationMs(value) {
    var m = /^([\d.]+)s$/.exec(String(value || '').trim());
    return m ? Math.round(parseFloat(m[1]) * 1000) : 0;
  }

  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function closeReason(ev) {
    var reason = (ev && ev.reason) ? String(ev.reason) : '';
    if (/api key|API_KEY|permission|PERMISSION_DENIED|unauthori/i.test(reason)) return Lx('lt.err_key');
    if (/quota|RESOURCE_EXHAUSTED|rate/i.test(reason)) return Lx('lt.err_quota');
    return Lx('lt.closed') + (ev && ev.code ? ' (' + Lx('lt.code') + ' ' + ev.code + ')' : '') + (reason ? ': ' + reason.slice(0, 160) : '.');
  }


  function Player(ctx, gainValue, onSpeaking) {
    this.ctx = ctx;
    this.onSpeaking = onSpeaking || function () {};
    this.gain = ctx.createGain();
    this.gain.gain.value = gainValue;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -12;
    this.comp.knee.value = 18;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.003;
    this.comp.release.value = 0.15;
    this.gain.connect(this.comp);
    this.comp.connect(ctx.destination);
    this.sources = new Set();
    this.pending = [];
    this.pendingDur = 0;
    this.cursor = 0;
    this.playing = false;
  }
  Player.prototype.busy = function () { return this.sources.size > 0 || this.pending.length > 0; };
  Player.prototype.push = function (bytes) {
    var n = Math.floor(bytes.byteLength / 2);
    if (!n) return;
    var view = new Int16Array(bytes.buffer, bytes.byteOffset, n);
    var buf = this.ctx.createBuffer(1, n, OUT_RATE);
    var ch = buf.getChannelData(0);
    for (var i = 0; i < n; i++) ch[i] = view[i] / 32768;
    if (this.playing) { this.schedule(buf); return; }
    this.pending.push(buf);
    this.pendingDur += buf.duration;
    if (this.pendingDur >= PREROLL_SEC) this.flush();
  };
  Player.prototype.flush = function () {
    if (!this.pending.length) return;
    var list = this.pending;
    this.pending = [];
    this.pendingDur = 0;
    for (var i = 0; i < list.length; i++) this.schedule(list[i]);
  };
  Player.prototype.schedule = function (buf) {
    var self = this;
    var src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.gain);
    var now = this.ctx.currentTime;
    if (this.cursor < now + 0.03) this.cursor = now + 0.03;
    src.start(this.cursor);
    this.cursor += buf.duration;
    this.sources.add(src);
    if (!this.playing) { this.playing = true; this.onSpeaking(true); }
    src.onended = function () {
      self.sources.delete(src);
      if (!self.sources.size && !self.pending.length && self.playing) { self.playing = false; self.onSpeaking(false); }
    };
  };
  Player.prototype.stop = function () {
    this.sources.forEach(function (s) { try { s.onended = null; s.stop(); } catch (e) {} });
    this.sources.clear();
    this.pending = [];
    this.pendingDur = 0;
    this.cursor = 0;
    if (this.playing) { this.playing = false; this.onSpeaking(false); }
  };
  Player.prototype.close = function () {
    this.stop();
    try { this.gain.disconnect(); this.comp.disconnect(); } catch (e) {}
  };


  var STEP_TOOL = 'next_lesson_step';
  var FINISH_TOOL = 'complete_learning_session';
  var LESSON_KEY = 'vz_lesson_progress_v1';
  var LESSON_KEEP_MS = 14 * 86400000;
  var LESSON_KEEP_MAX = 30;
  var STEP_DONE_SHARE = 0.6;
  var STEP_MAX_HOLDS = 2;
  var MAX_KEEP_GOING = 4;
  var CLOSING_RE = /that'?s (all|it) for today|(end|finish) (of )?(our|the|this|today'?s) (lesson|session|class)|see you (next time|again soon|in (the|our) next)|until next time|hẹn gặp lại|kết thúc (buổi|bài|tiết) học|(buổi|bài) học (hôm nay|của (chúng ta|mình)).{0,30}(đến đây|kết thúc)|dừng (lại )?(ở|tại) đây|(eso es )?todo por hoy|terminamos por hoy|hasta (la próxima|luego|pronto)|nos vemos (pronto|luego|la próxima)/i;
  var STOP_RE = /\b(bye|goodbye|stop|have to go|gotta go|finish|enough)\b|tạm biệt|dừng|kết thúc|nghỉ|thôi|bận|để (hôm|lúc|khi) khác|adiós|hasta luego|tengo que irme|me voy|terminar|basta/i;
  var WRAP_MS = 25000;
  var HINT_TEXT = '[APP] HINT';
  var RESTORED_TEXT = '[APP] CONNECTION RESTORED - this is the same session. Do not greet again. Continue from here:\n';
  var KEEP_GOING_TEXT = '[APP] LESSON NOT FINISHED - the learner did not ask to stop and there is time left. Do not say goodbye. Continue the LESSON PLAN now with one new example or question.';

  function lessonStore() {
    try { var d = JSON.parse(global.localStorage.getItem(LESSON_KEY) || '{}'); return d && typeof d === 'object' && !Array.isArray(d) ? d : {}; } catch (e) { return {}; }
  }
  function lessonResume(id) {
    var x = id && lessonStore()[id];
    return x && x.s > 1 && Date.now() - x.t < LESSON_KEEP_MS ? { step: x.s, total: x.n } : null;
  }
  function lessonRemember(id, step, total) {
    if (!id) return;
    var d = lessonStore();
    if (step > 1 && step <= total) d[id] = { s: step, n: total, t: Date.now() };
    else delete d[id];
    Object.keys(d).sort(function (a, b) { return d[b].t - d[a].t; }).slice(LESSON_KEEP_MAX).forEach(function (k) { delete d[k]; });
    try { global.localStorage.setItem(LESSON_KEY, JSON.stringify(d)); } catch (e) {}
  }

  function LessonPacer(plan) {
    this.plan = plan;
    this.index = plan.start || 0;
    this.elapsedMs = 0;
    this.runningAt = 0;
    this.stepAt = 0;
    this.holds = 0;
    this.extras = 0;
    this.wrapped = false;
    this.closings = 0;
    this.stopped = false;
  }
  LessonPacer.prototype.run = function (on) {
    var now = Date.now();
    if (this.runningAt) this.elapsedMs += now - this.runningAt;
    this.runningAt = on ? now : 0;
  };
  LessonPacer.prototype.elapsed = function () {
    return (this.elapsedMs + (this.runningAt ? Date.now() - this.runningAt : 0)) / 1000;
  };
  LessonPacer.prototype.total = function () { return this.plan.steps.length; };
  LessonPacer.prototype.finished = function () { return this.index >= this.total(); };
  LessonPacer.prototype.info = function (status, extra) {
    return Object.assign({ status: status, minutes_passed: Math.round(this.elapsed() / 6) / 10,
      lesson_minutes: Math.round(this.plan.min_sec / 60) + '-' + Math.round(this.plan.max_sec / 60) }, extra);
  };
  LessonPacer.prototype.current = function () {
    if (this.finished()) return { step: 'extra', title: this.extra().title };
    return { step: this.index + 1, title: this.plan.steps[this.index].title };
  };
  LessonPacer.prototype.extra = function () {
    var list = this.plan.extras;
    return list[Math.max(0, this.extras - 1) % list.length];
  };
  LessonPacer.prototype.wrap = function () {
    this.wrapped = true;
    return this.info('wrap_up', { instruction: 'The lesson time is complete. Let the learner recall two or three things from today, then call '
      + FINISH_TOOL + ', say one specific thing they did well and the next objective, and say goodbye. If the learner wants to continue, continue.' });
  };
  LessonPacer.prototype.next = function (args) {
    var elapsed = this.elapsed(), spent = elapsed - this.stepAt, extra = this.finished();
    if (this.wrapped || elapsed >= this.plan.max_sec) return this.wrap();
    var need = extra ? (this.extras ? this.plan.extra_sec : 0) : this.plan.steps[this.index].min_sec;
    if (!(args && args.learner_asked_to_skip === true) && spent < need && this.holds < STEP_MAX_HOLDS) {
      this.holds++;
      return this.info('stay', Object.assign(this.current(), { minutes_left_in_step: Math.max(0.5, Math.round((need - spent) / 30) / 2),
        instruction: 'Too early to move on. Continue this step without mentioning it: use the materials you have not used yet, then add at least '
          + 'four new examples or lines of your own at the same level and let the learner produce something new with each one. Then call ' + STEP_TOOL + ' again.' }));
    }
    this.stepAt = elapsed;
    this.holds = 0;
    if (extra) this.extras++; else this.index++;
    if (!this.finished()) {
      var step = this.plan.steps[this.index];
      return this.info('next_step', { step: this.index + 1, title: step.title, at_least_learner_answers: step.answers,
        instruction: step.instruction, materials: step.material });
    }
    if (elapsed >= this.plan.min_sec) return this.wrap();
    if (!extra) this.extras++;
    var more = this.extra();
    return this.info('next_step', { step: 'extra', title: more.title, at_least_learner_answers: 5, instruction: more.instruction });
  };
  LessonPacer.prototype.refuseFinish = function (args) {
    if (args && args.learner_asked_to_stop === true) this.stopped = true;
    if (this.wrapped || this.stopped || this.elapsed() >= this.plan.min_sec) return null;
    return this.info('lesson_not_finished', Object.assign({ saved: false }, this.current(), {
      instruction: 'The lesson is not finished and nothing was saved. Do not say goodbye and do not mention this. Continue the current step with new '
        + 'examples and questions, and call ' + STEP_TOOL + ' when the learner has finished it.' }));
  };
  LessonPacer.prototype.resumeStep = function () {
    if (this.finished()) return 0;
    var done = this.elapsed() - this.stepAt >= this.plan.steps[this.index].min_sec * STEP_DONE_SHARE;
    return this.index + (done ? 2 : 1);
  };

  function LiveTeacherClient(opts) {
    this.opts = opts || {};
    this.channel = this.opts.channel || 'teacher_live';
    this.on = this.opts.on || {};
    this.state = 'idle';
    this.ws = null;
    this.inbound = Promise.resolve();
    this.stats = { audioChunksSent: 0, toolCalls: 0, reconnects: 0 };
  }

  LiveTeacherClient.prototype.emit = function (name) {
    var fn = this.on[name];
    if (!fn) return;
    try { fn.apply(null, Array.prototype.slice.call(arguments, 1)); } catch (e) { console.error('[LiveTeacher] handler ' + name, e); }
  };

  Object.defineProperty(LiveTeacherClient.prototype, 'active', {
    get: function () { return ['connecting', 'live', 'reconnecting', 'ending'].indexOf(this.state) >= 0; }
  });

  LiveTeacherClient.prototype.setState = function (state, text) {
    this.state = state;
    if (this.call) this.call.run(state === 'live' || state === 'ending');
    this.syncPacer();
    syncWakeLock();
    this.emit('status', state, text || '');
  };

  LiveTeacherClient.prototype.syncPacer = function () {
    if (this.pacer) this.pacer.run(this.state === 'live' && !this.paused);
  };

  LiveTeacherClient.prototype.lessonProgress = function () {
    var p = this.pacer;
    return p ? { step: Math.min(p.index + 1, p.total()), total: p.total() } : null;
  };

  LiveTeacherClient.prototype.keepGoing = function (user, teacher) {
    if (user) this.lastUserText = user;
    var p = this.pacer;
    if (!p || this.ending || this.state !== 'live' || p.closings >= MAX_KEEP_GOING || !CLOSING_RE.test(teacher) || STOP_RE.test(this.lastUserText || '')) return;
    if (!p.refuseFinish({})) return;
    p.closings++;
    this.sendText(KEEP_GOING_TEXT);
  };

  LiveTeacherClient.prototype.lessonTool = function (name, args) {
    if (!this.pacer) return null;
    if (name === STEP_TOOL) {
      var result = this.ending ? this.pacer.wrap() : this.pacer.next(args);
      this.emit('lesson', this.lessonProgress());
      return result;
    }
    return name === FINISH_TOOL && !this.ending ? this.pacer.refuseFinish(args) : null;
  };

  LiveTeacherClient.prototype.api = function (path, body, keepalive, timeoutMs) {
    var init = (this.opts.getInitData && this.opts.getInitData()) || 'app-local';
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = (ctl && timeoutMs) ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, timeoutMs) : null;
    return fetch(path, {
      method: 'POST',
      keepalive: !!keepalive,
      signal: ctl ? ctl.signal : undefined,
      headers: { 'X-App-Session': init, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || !d.ok) throw new Error(d.message || Lx('wp.error'));
        return d;
      });
    }, function (err) {
      if (err && err.name === 'AbortError') throw new Error(Lx('lt.timeout'));
      throw err;
    }).finally(function () { if (timer) clearTimeout(timer); });
  };

  LiveTeacherClient.prototype.start = async function () {
    if (this.active) return;
    if (this.state === 'dropped') this.stop('replaced');
    if (LIVE_CLIENTS.indexOf(this) < 0) LIVE_CLIENTS.push(this);
    var keys = ((this.opts.getKeys && this.opts.getKeys()) || []).map(function (k) { return String(k || '').trim(); }).filter(Boolean);
    if (!keys.length) throw new Error(Lx('lt.no_key'));
    this.keys = shuffle(keys);
    this.keyIndex = 0;
    this.learnerTurns = 0;
    this.teacherTurns = 0;
    this.userText = '';
    this.teacherText = '';
    this.startedAt = Date.now();
    this.summary = null;
    this.summarySaved = false;
    this.summarySavedAt = 0;
    this.privateCall = false;
    this.sessionId = null;
    this.handle = null;
    this.everLive = false;
    this.reconnects = 0;
    this.userStopped = false;
    this.ending = false;
    this.endingAt = 0;
    this.lastTurnCompleteAt = 0;
    this.pendingReconnect = false;
    this.toolsInFlight = 0;
    this.endReported = false;
    this.cancelled = new Set();
    this.paused = false;
    this.lastLevelAt = 0;
    this.saved = { ok: 0, failed: 0, mistakes: 0, vocabulary: 0, events: 0 };
    this.pacer = null;
    this.lastUserText = '';
    this.transcript = [];
    this.transcriptChars = 0;
    clearTimeout(this.analysisTimer);
    this.analysisTimer = null;
    this.call = this.opts.call || null;
    this.bindClock();
    this.setState('connecting', Lx('lt.preparing'));
    try {
      this.createAudioContext();
      var ctxBody = this.opts.clientContext ? this.opts.clientContext() : null;
      var liveLevel = typeof this.opts.liveLevel === 'function' ? this.opts.liveLevel() : (this.opts.liveLevel || '');
      if (liveLevel) ctxBody = Object.assign({}, ctxBody || {}, { live_level: String(liveLevel) });
      try {
        var TP = global.AppWebView && global.AppWebView.teacher && global.AppWebView.teacher.get();
        if (TP) ctxBody = Object.assign({}, ctxBody || {}, { teacher: TP.id, voice: TP.voice });
      } catch (personaErr) {}
      if (this.call && this.call.minutes) ctxBody = Object.assign({}, ctxBody || {}, { call_minutes: this.call.minutes });
      if (this.opts.save && !this.opts.save()) { ctxBody = Object.assign({}, ctxBody || {}, { save: false }); this.privateCall = true; }
      var focus = typeof this.opts.focus === 'function' ? this.opts.focus() : (this.opts.focus || '');
      var d = await this.api('/api/vip/teacher/live/setup', { channel: this.channel, client_context: ctxBody, focus: focus || '' }, false, SETUP_TIMEOUT_MS);
      this.sessionId = d.session_id;
      this.setupMsg = d.setup;
      this.modelCandidates = Array.isArray(d.model_candidates) && d.model_candidates.length ? d.model_candidates.slice() : [String(d.model || d.setup.model || '').replace(/^models\//, '')];
      this.modelIndex = 0;
      this.activeModel = this.modelCandidates[0] || String(d.model || '').replace(/^models\//, '');
      this.toolPolicy = d.tool_policy || {};
      this.toolAliases = d.tool_aliases || {};
      this.schedulingField = d.scheduling_field || 'response';
      this.openingText = d.opening_text || '';
      this.endingText = d.ending_text || '';
      this.learner = d.learner || {};
      this.focus = d.focus || '';
      this.emit('ready', this.learner, this.focus);
      this.lessonId = this.opts.lessonId ? this.opts.lessonId() : '';
      this.pacer = d.lesson_plan ? new LessonPacer(d.lesson_plan) : null;
      if (this.userStopped) return;
      await this.openAudio();
      if (this.userStopped) return;
      this.setState('connecting', Lx('lt.connecting'));
      await this.connect(false);
    } catch (e) {
      if (this.userStopped) return;
      this.fail(e);
      throw e;
    }
  };

  LiveTeacherClient.prototype.bindClock = function () {
    var self = this;
    if (!this.call) return;
    this.call.onTick = function (used, left) { self.emit('clock', used, left); };
    this.call.onUp = function (left) {
      if (left <= 0) { self.timeUp = true; self.stop('time'); return; }
      if (left <= WRAP_MS && self.state === 'live' && !self.ending) { self.timeUp = true; self.end(); }
    };
  };

  LiveTeacherClient.prototype.hint = function () { return this.state === 'live' && this.sendText(HINT_TEXT); };

  LiveTeacherClient.prototype.canRedial = function () {
    return !!(this.everLive && !this.ending && this.call && this.call.canResume());
  };

  LiveTeacherClient.prototype.drop = function () {
    var ws = this.ws;
    this.ws = null;
    clearTimeout(this.reconnectTimer);
    this.pendingReconnect = false;
    try { ws && ws.close(1000, 'dropped'); } catch (e) {}
    this.teardownAudio();
    this.setState('dropped', Lx('lt.dropped'));
  };

  LiveTeacherClient.prototype.redial = async function () {
    if (this.state !== 'dropped' || !this.canRedial()) return false;
    this.reconnects = 0;
    this.paused = false;
    this.setState('reconnecting', Lx('lt.resuming'));
    try {
      this.createAudioContext();
      await this.openAudio();
      if (this.state !== 'reconnecting') return false;
      var resumed = !!this.handle;
      await this.connect(true);
      if (!resumed) {
        this.sendText(RESTORED_TEXT + this.transcript.slice(-6).map(function (x) { return (x.r === 'L' ? 'LEARNER: ' : 'TEACHER: ') + x.t; }).join('\n'));
      }
      return true;
    } catch (e) {
      if (!this.userStopped) { this.emit('error', e); this.drop(); }
      return false;
    }
  };

  LiveTeacherClient.prototype.createAudioContext = function () {
    var Ctx = global.AudioContext || global.webkitAudioContext;
    if (!Ctx) throw new Error(Lx('lt.no_audio'));
    try { this.ctx = new Ctx({ sampleRate: IN_RATE }); } catch (e) { this.ctx = new Ctx(); }
    try { this.ctx.resume(); } catch (e) {}
  };

  LiveTeacherClient.prototype.openAudio = async function () {
    if (!this.ctx) this.createAudioContext();
    try { await this.ctx.resume(); } catch (e) {}
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (err) {
      var fail = new Error(Lx(err && err.name === 'NotAllowedError' ? 'wp.mic_denied' : 'wp.mic_fail'));
      fail.mic = true;
      throw fail;
    }
    if (this.userStopped) { this.teardownAudio(); return; }
    var self = this;
    this.source = this.ctx.createMediaStreamSource(this.mic);
    this.processor = this.ctx.createScriptProcessor(CAPTURE_FRAMES, 1, 1);
    this.processor.onaudioprocess = function (e) { self.onMic(e); };
    this.source.connect(this.processor);
    this.mute = this.ctx.createGain();
    this.mute.gain.value = 0;
    this.processor.connect(this.mute);
    this.mute.connect(this.ctx.destination);
    this.player = new Player(this.ctx, OUTPUT_GAIN, function (on) { self.emit('speaking', on); });
  };

  LiveTeacherClient.prototype.onMic = function (e) {
    var input = e.inputBuffer.getChannelData(0);
    var now = Date.now();
    if (now - this.lastLevelAt >= LEVEL_EVERY_MS) {
      this.lastLevelAt = now;
      var sum = 0;
      for (var i = 0; i < input.length; i += 4) sum += input[i] * input[i];
      this.emit('level', this.paused ? 0 : Math.min(1, Math.sqrt(sum / Math.max(1, input.length / 4)) * 4));
    }
    var ws = this.ws;
    if (this.paused) return;
    var pcm = floatToPcm16(downsample(input, this.ctx.sampleRate, IN_RATE));
    if (typeof this.audioTap === 'function') { try { this.audioTap(pcm); } catch (tapError) { console.warn('[LiveTeacher] audio tap', tapError); } }
    if (!ws || ws.readyState !== 1 || !this.setupDone) return;
    try {
      ws.send(JSON.stringify({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: bytesToB64(pcm) } } }));
      this.stats.audioChunksSent++;
    } catch (err) {}
  };

  LiveTeacherClient.prototype.pause = function () {
    if (this.state !== 'live' || this.paused) return false;
    this.paused = true;
    this.syncPacer();
    var ws = this.ws;
    try { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })); } catch (e) {}
    this.emit('paused', true);
    return true;
  };

  LiveTeacherClient.prototype.resumeMic = function () {
    if (!this.paused) return false;
    this.paused = false;
    this.syncPacer();
    try { this.ctx && this.ctx.resume(); } catch (e) {}
    this.emit('paused', false);
    return true;
  };

  LiveTeacherClient.prototype.connect = function (resume) {
    var self = this;
    return new Promise(function (resolve, reject) {
      var key = self.keys[self.keyIndex % self.keys.length];
      var ws;
      try { ws = new WebSocket(WS_URL + '?key=' + encodeURIComponent(key)); } catch (e) { reject(e); return; }
      var settled = false;
      self.ws = ws;
      self.setupDone = false;
      ws.binaryType = 'arraybuffer';
      ws.onopen = function () {
        var setup = JSON.parse(JSON.stringify(self.setupMsg));
        setup.sessionResumption = self.handle ? { handle: self.handle } : {};
        ws.send(JSON.stringify({ setup: setup }));
      };
      ws.onmessage = function (ev) {
        self.inbound = self.inbound.then(function () { return self.onMessage(ws, ev.data); })
          .catch(function (err) { console.error('[LiveTeacher] message', err); });
      };
      ws.onerror = function () {};
      ws.onclose = function (ev) {
        if (ws !== self.ws) return;
        if (!settled) {
          settled = true;
          self.ws = null;
          if (!self.userStopped && !resume && self.keyIndex + 1 < self.keys.length) {
            self.keyIndex++;
            self.connect(false).then(resolve, reject);
            return;
          }
          if (!self.userStopped && !resume && self.modelCandidates && self.modelIndex + 1 < self.modelCandidates.length) {
            self.modelIndex++;
            self.activeModel = self.modelCandidates[self.modelIndex];
            self.setupMsg.model = 'models/' + self.activeModel;
            self.keyIndex = 0;
            self.handle = null;
            console.warn('[LiveTeacher] falling back to model:', self.activeModel);
            self.connect(false).then(resolve, reject);
            return;
          }
          reject(new Error(closeReason(ev) + ' (model: ' + (self.activeModel || 'unknown') + ')'));
          return;
        }
        self.onClose(ev);
      };
      self._resolveSetup = function () {
        if (settled) return;
        settled = true;
        resolve();
      };
      self._abortSetup = function () {
        if (settled) return;
        settled = true;
        reject(new Error('stopped'));
      };
    });
  };

  LiveTeacherClient.prototype.setAudioTap = function (callback) { this.audioTap = (typeof callback === 'function') ? callback : null; };

  LiveTeacherClient.prototype.sendText = function (text) {
    var ws = this.ws;
    if (!text || !ws || ws.readyState !== 1) return false;
    ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: text }] }], turnComplete: true } }));
    return true;
  };

  LiveTeacherClient.prototype.onMessage = async function (ws, raw) {
    if (ws !== this.ws) return;
    var text;
    if (typeof raw === 'string') text = raw;
    else if (raw instanceof ArrayBuffer) text = new TextDecoder('utf-8').decode(new Uint8Array(raw));
    else if (raw && raw.text) text = await raw.text();
    else return;
    var msg;
    try { msg = JSON.parse(text); } catch (e) { return; }

    if (msg.setupComplete) {
      this.setupDone = true;
      var first = !this.everLive;
      this.everLive = true;
      console.info('[LiveTeacher] connected model:', this.activeModel || 'unknown');
      if (this._resolveSetup) this._resolveSetup();
      if (this.state !== 'ending') this.setState('live', first ? Lx('lt.ready') : Lx('lt.resumed'));
      if (first && this.pacer) this.emit('lesson', this.lessonProgress());
      if (first) this.sendText(this.openingText);
      return;
    }
    if (msg.sessionResumptionUpdate) {
      var u = msg.sessionResumptionUpdate;
      if (u.resumable && u.newHandle) this.handle = u.newHandle;
    }
    if (msg.goAway) this.scheduleReconnect(msg.goAway.timeLeft);
    if (msg.toolCall) this.handleToolCall(msg.toolCall);
    if (msg.toolCallCancellation) {
      var ids = msg.toolCallCancellation.ids || [];
      for (var i = 0; i < ids.length; i++) this.cancelled.add(ids[i]);
    }
    if (msg.error) {
      var liveError = String(msg.error.message || JSON.stringify(msg.error)).slice(0, 200);
      this.emit('notice', 'AI Live: ' + liveError);
      if (!this.setupDone && ws && ws.readyState === 1) {
        try { ws.close(1011, liveError.slice(0, 120)); } catch (e) {}
        return;
      }
    }

    var sc = msg.serverContent;
    if (!sc) return;
    if (sc.interrupted) {
      this.player && this.player.stop();
      this.emit('interrupted');
    }
    if (sc.inputTranscription && sc.inputTranscription.text) {
      this.userText += sc.inputTranscription.text;
      this.emit('userText', this.userText.trim());
    }
    if (sc.outputTranscription && sc.outputTranscription.text) {
      this.teacherText += sc.outputTranscription.text;
      this.emit('teacherText', this.teacherText.trim());
    }
    var parts = (sc.modelTurn && sc.modelTurn.parts) || [];
    for (var p = 0; p < parts.length; p++) {
      var inline = parts[p].inlineData;
      if (inline && inline.data && this.player) this.player.push(b64ToBytes(inline.data));
    }
    if (sc.generationComplete && this.player) this.player.flush();
    if (sc.turnComplete) {
      if (this.player) this.player.flush();
      this.finishTurn();
    }
  };

  LiveTeacherClient.prototype.addTranscript = function (role, text) {
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, TRANSCRIPT_LINE_CHARS);
    if (!text || !this.transcript) return;
    this.transcript.push({ r: role, t: text });
    this.transcriptChars += text.length;
    while (this.transcript.length > 1 && (this.transcriptChars > TRANSCRIPT_MAX_CHARS || this.transcript.length > TRANSCRIPT_MAX_LINES)) {
      this.transcriptChars -= this.transcript.shift().t.length;
    }
  };

  LiveTeacherClient.prototype.finishTurn = function () {
    var user = this.userText.trim(), teacher = this.teacherText.trim();
    if (user) this.learnerTurns++;
    if (teacher) this.teacherTurns++;
    if (user) this.addTranscript('L', user);
    if (teacher) this.addTranscript('T', teacher);
    this.userText = '';
    this.teacherText = '';
    this.lastTurnCompleteAt = Date.now();
    if (user || teacher) this.emit('turn', { user: user, teacher: teacher });
    this.keepGoing(user, teacher);
    if (this.pendingReconnect) this.doReconnect();
  };

  LiveTeacherClient.prototype.handleToolCall = async function (toolCall) {
    var self = this;
    var calls = (toolCall && toolCall.functionCalls) || [];
    var blocking = [];
    await Promise.all(calls.map(async function (fc) {
      var canonical = (self.toolAliases && self.toolAliases[fc.name]) || fc.name;
      var policy = self.toolPolicy[canonical] || { blocking: true, scheduling: null };
      var args = fc.args || {};
      var result = self.lessonTool(canonical, args);
      var local = !!result;
      self.stats.toolCalls++;
      if (!local) self.toolsInFlight++;
      if (!local) try {
        var d = await self.api('/api/vip/teacher/tool', { name: fc.name, args: args, session_id: self.sessionId, call_id: fc.id || '' }, false, TOOL_TIMEOUT_MS);
        result = d.result || {};
      } catch (e) {
        result = { saved: false, error: String((e && e.message) || e).slice(0, 200) };
      } finally {
        self.toolsInFlight--;
      }
      if (!local && policy.kind !== 'read' && !result.duplicate) {
        if (result.saved) {
          self.saved.ok++;
          if (canonical === 'log_mistake') self.saved.mistakes++;
          else if (canonical === 'record_vocab_usage') self.saved.vocabulary += (result.count || 1);
          else if (canonical === 'record_learning_event') self.saved.events++;
        } else {
          self.saved.failed++;
        }
        self.emit('saved', canonical, !!result.saved, self.saved);
      }
      if (SUMMARY_TOOLS[canonical] && result.saved) {
        self.summary = result.summary || null;
        self.summarySaved = true;
        self.summarySavedAt = Date.now();
        self.emit('summary', self.summary);
      }
      self.emit('tool', canonical, args, result);
      if (self.cancelled.has(fc.id)) return;
      var response = { id: fc.id, name: fc.name, response: Object.assign({}, result) };
      if (policy.scheduling) {
        if (self.schedulingField !== 'response') response.scheduling = policy.scheduling;
        if (self.schedulingField !== 'top') response.response.scheduling = policy.scheduling;
      }
      if (policy.blocking) blocking.push(response);
      else self.sendToolResponses([response]);
    }));
    if (blocking.length) this.sendToolResponses(blocking);
  };

  LiveTeacherClient.prototype.sendToolResponses = function (list) {
    var ws = this.ws;
    if (!list.length || !ws || ws.readyState !== 1) return;
    try { ws.send(JSON.stringify({ toolResponse: { functionResponses: list } })); } catch (e) {}
  };

  LiveTeacherClient.prototype.scheduleReconnect = function (timeLeft) {
    if (this.pendingReconnect || !this.active) return;
    this.pendingReconnect = true;
    var self = this;
    var ms = parseDurationMs(timeLeft) || 5000;
    this.reconnectTimer = setTimeout(function () { self.doReconnect(); }, Math.max(0, Math.min(ms - 1500, 8000)));
  };

  LiveTeacherClient.prototype.doReconnect = async function () {
    if (!this.pendingReconnect) return;
    this.pendingReconnect = false;
    clearTimeout(this.reconnectTimer);
    if (!this.handle || !this.active) return;
    var old = this.ws;
    this.ws = null;
    try { old && old.close(1000, 'reconnect'); } catch (e) {}
    await this.resume(Lx('lt.switching'));
  };

  LiveTeacherClient.prototype.resume = async function (text) {
    if (this.state !== 'ending') this.setState('reconnecting', text || Lx('lt.resuming'));
    this.stats.reconnects++;
    try {
      await this.connect(true);
      this.reconnects = 0;
    } catch (e) {
      if (this.userStopped) return;
      if (this.reconnects < MAX_RECONNECTS && this.handle) {
        this.reconnects++;
        await sleep(500 * this.reconnects);
        return this.resume(text);
      }
      this.fail(e);
    }
  };

  LiveTeacherClient.prototype.onClose = function (ev) {
    this.ws = null;
    if (this.userStopped || this.state === 'ended' || this.state === 'idle') return;
    if (this.ending) { this.stop('ended'); return; }
    if (this.handle && this.reconnects < MAX_RECONNECTS) {
      this.reconnects++;
      var self = this;
      setTimeout(function () { if (!self.userStopped) self.resume(Lx('lt.lost')); }, 300 * this.reconnects);
      return;
    }
    this.fail(new Error(closeReason(ev)));
  };

  LiveTeacherClient.prototype.end = async function () {
    if (!this.active) return;
    if (this.ending || this.state !== 'live' || this.learnerTurns < 2 || this.summarySaved) {
      this.stop(this.ending ? 'skip' : 'user');
      return;
    }
    this.ending = true;
    this.endingAt = Date.now();
    this.setState('ending', Lx('lt.summarizing'));
    this.sendText(this.endingText);
    var deadline = Date.now() + END_TIMEOUT_MS;
    while (this.state === 'ending' && Date.now() < deadline) {
      await sleep(250);
      var idle = !(this.player && this.player.busy()) && !this.toolsInFlight;
      if (!idle) continue;
      if (this.summarySaved) {
        if (this.lastTurnCompleteAt > this.summarySavedAt || Date.now() - this.summarySavedAt > 4000) break;
      } else if (this.lastTurnCompleteAt > this.endingAt && Date.now() - this.lastTurnCompleteAt > 2500) {
        break;
      }
    }
    if (this.state === 'ending') this.stop('ended');
  };

  LiveTeacherClient.prototype.stop = function (reason) {
    if (this.state === 'idle' || this.state === 'ended') return;
    this.userStopped = true;
    clearTimeout(this.reconnectTimer);
    if (this._abortSetup) this._abortSetup();
    var ws = this.ws;
    this.ws = null;
    try { ws && ws.close(1000, 'session end'); } catch (e) {}
    this.teardownAudio();
    this.paused = false;
    if (this.pacer && this.everLive) lessonRemember(this.lessonId, this.pacer.resumeStep(), this.pacer.total());
    this.setState('ended', reason === 'error' ? '' : Lx('lt.stopped'));
    if (this.call && (this.everLive || reason !== 'error')) this.call.close();
    this.reportEnd(reason || 'user');
  };

  LiveTeacherClient.prototype.fail = function (err) {
    if (this.state === 'ended') return;
    this.emit('error', err instanceof Error ? err : new Error(String(err)));
    if (this.canRedial()) { this.drop(); return; }
    if (this.state !== 'idle') this.stop('error');
    else this.teardownAudio();
  };

  LiveTeacherClient.prototype.teardownAudio = function () {
    try { if (this.processor) { this.processor.onaudioprocess = null; this.processor.disconnect(); } } catch (e) {}
    try { this.source && this.source.disconnect(); } catch (e) {}
    try { this.mute && this.mute.disconnect(); } catch (e) {}
    try { this.mic && this.mic.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { this.player && this.player.close(); } catch (e) {}
    try { this.ctx && this.ctx.close(); } catch (e) {}
    this.processor = this.source = this.mute = this.mic = this.player = this.ctx = null;
  };

  function jsonBytes(value) {
    var text = JSON.stringify(value);
    try { return new TextEncoder().encode(text).length; } catch (e) { return text.length * 3; }
  }

  LiveTeacherClient.prototype.reportEnd = async function (reason) {
    if (this.endReported || !this.sessionId) { this.emit('ended', { reason: reason, session: null }); return; }
    this.endReported = true;
    if (this.userText.trim()) this.addTranscript('L', this.userText.trim());
    if (this.teacherText.trim()) this.addTranscript('T', this.teacherText.trim());
    this.userText = this.teacherText = '';
    var body = {
      session_id: this.sessionId, reason: reason, learner_turns: this.learnerTurns, teacher_turns: this.teacherTurns,
      duration_sec: Math.round((this.call ? this.call.used() : Date.now() - this.startedAt) / 1000)
    };
    if (!this.privateCall && this.transcript && this.transcript.length) body.transcript = this.transcript.slice();
    var unloading = reason === 'pagehide';
    while (unloading && body.transcript && body.transcript.length > 1 && jsonBytes(body) > KEEPALIVE_MAX_BYTES) body.transcript.shift();
    var keepalive = jsonBytes(body) <= KEEPALIVE_MAX_BYTES;
    var saved = Object.assign({ summary: !!this.summarySaved }, this.saved || {});
    try {
      var d = await this.api('/api/vip/teacher/live/end', body, keepalive, END_REPORT_TIMEOUT_MS);
      this.emit('ended', { reason: reason, session: d.session || null, summary: this.summary, saved: saved, recorded: true,
                           analysis: d.analysis || 'none' });
      if (d.analysis === 'queued' && !unloading) this.pollAnalysis(this.sessionId, 0);
    } catch (e) {
      this.emit('ended', { reason: reason, session: null, summary: this.summary, saved: saved, recorded: false, error: e.message });
    }
  };

  LiveTeacherClient.prototype.pollAnalysis = function (sessionId, attempt) {
    var self = this;
    clearTimeout(this.analysisTimer);
    if (attempt >= ANALYSIS_POLL_MAX) { this.emit('analysis', { status: 'timeout', session_id: sessionId }); return; }
    this.analysisTimer = setTimeout(function () {
      if (self.sessionId !== sessionId) return;
      self.api('/api/vip/teacher/session/analysis', { session_id: sessionId }, false, END_REPORT_TIMEOUT_MS).then(function (d) {
        if (self.sessionId !== sessionId) return;
        if (d.status === 'done' || d.status === 'failed' || d.status === 'error' || d.status === 'none') {
          self.emit('analysis', { status: d.status, reason: d.reason || '', result: d.result || null, session: d.session || null,
                                  session_id: sessionId });
        } else {
          if (attempt === 0) self.emit('analysis', { status: 'running', session_id: sessionId });
          self.pollAnalysis(sessionId, attempt + 1);
        }
      }, function () { self.pollAnalysis(sessionId, attempt + 1); });
    }, attempt === 0 ? 2500 : ANALYSIS_POLL_MS);
  };

  LiveTeacherClient._wakeLockInternals = { sync: syncWakeLock, held: function () { return !!wakeLock; }, clients: LIVE_CLIENTS };

  LiveTeacherClient.Player = Player;
  LiveTeacherClient.LessonPacer = LessonPacer;
  LiveTeacherClient.lessonResume = lessonResume;
  LiveTeacherClient.version = 'VOZNELI_1';
  global.LiveTeacherClient = LiveTeacherClient;

  global.addEventListener('message', function (ev) {
    var d = ev && ev.data;
    if (!d || d.type !== 'app-pro-timeup') return;
    if (ev.source && global.parent && ev.source !== global.parent) return;
    for (var i = 0; i < LIVE_CLIENTS.length; i++) {
      var c = LIVE_CLIENTS[i];
      if (c && c.active && !c.ending) { c.timeUp = true; try { c.end(); } catch (e) { try { c.stop('user'); } catch (_) {} } }
    }
  });

  var LEVEL_KEY = 'vz_live_level';
  var USER_KEY = 'vz_user_level';
  var LEVELS = [['A1', 85], ['A2', 65], ['B1', 40], ['B2', 20], ['C1', 5], ['C2', 0]].map(function (p) {
    var x = { code: p[0], label: p[0], vi: p[1] };
    ['name', 'short', 'hint'].forEach(function (k) {
      Object.defineProperty(x, k, { enumerable: true, get: function () { return Lx('lt.' + k + '_' + p[0].toLowerCase()); } });
    });
    return x;
  });
  function norm(v) {
    v = String(v || '').trim().toUpperCase().slice(0, 2);
    return LEVELS.some(function (x) { return x.code === v; }) ? v : '';
  }
  function store(key, v) {
    try { if (v) global.localStorage.setItem(key, v); else global.localStorage.removeItem(key); } catch (e) {}
  }
  function read(key) {
    try { return norm(global.localStorage.getItem(key)); } catch (e) { return ''; }
  }
  function levelUser() { return read(USER_KEY) || 'A1'; }
  function levelSetUser(v) {
    v = norm(v); if (!v) return levelUser();
    store(USER_KEY, v);
    if (read(LEVEL_KEY) === v) store(LEVEL_KEY, '');
    return v;
  }
  function levelChosen() {
    var v = read(LEVEL_KEY);
    return v && v !== levelUser() ? v : '';
  }
  function levelGet() { return levelChosen() || levelUser(); }
  function levelSet(v) {
    v = norm(v);
    if (!v) return levelGet();
    store(LEVEL_KEY, v === levelUser() ? '' : v);
    return levelGet();
  }
  function levelInfo(v) {
    v = norm(v) || levelGet();
    for (var i = 0; i < LEVELS.length; i++) if (LEVELS[i].code === v) return LEVELS[i];
    return LEVELS[0];
  }
  function levelHint(v) { return levelInfo(v).hint; }
  function supportLang() {
    try {
      var I = global.AppI18n; var c = (I && I.support && I.support()) || 'vi'; var i = I && I.info ? I.info(c) : null;
      return { code: c, native: (i && i.native) || c };
    } catch (e) { return { code: 'vi', native: 'Tiếng Việt' }; }
  }
  function levelMix(v) {
    var x = levelInfo(v), s = supportLang();
    if (s.code === 'es') return '🇪🇸 100% español';
    return Lx('lt.mix', { flag: s.code === 'vi' ? '🇻🇳' : '🗣️', n: x.vi, lang: s.code === 'vi' ? 'tiếng Việt' : s.native, m: 100 - x.vi });
  }
  function levelSource() {
    var u = levelUser(), c = levelChosen();
    return c ? Lx('lt.src_chosen', { c: c, u: u }) : Lx('lt.src_user', { u: u });
  }
  global.LiveLevel = { KEY: LEVEL_KEY, USER_KEY: USER_KEY, LEVELS: LEVELS, get: levelGet, set: levelSet, user: levelUser, setUser: levelSetUser,
    chosen: levelChosen, source: levelSource, hint: levelHint, info: levelInfo, mix: levelMix };
})(window);
