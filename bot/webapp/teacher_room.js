(function () {
  'use strict';
  var Lx = function (k, v) { return window.AppI18n.t(k, v); };
  var T = window.TEACHER_TOPICS;
  if (!T || !document.getElementById('panel-teacher')) return;

  var TP = (window.AppWebView && window.AppWebView.teacher) || null;
  var PERSONA = TP ? TP.get() : { id: 'lily', title: 'Cô Lily', lower: 'cô Lily', voice: 'Aoede', voiceVi: '', img: { still: 'lily_avatar.webp', idle: 'lily_idle.webp', talk: 'lily_talk.webp' } };
  var TEACHER = PERSONA.title;
  var TEACHER_LOWER = PERSONA.lower || PERSONA.title.charAt(0).toLowerCase() + PERSONA.title.slice(1);
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); };
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  var K_FAV = 'vz_tr_fav_v1', K_REC = 'vz_tr_recent_v1', K_CALLS = 'vz_tr_calls_v1', K_NAME = 'vz_tr_name_v1';
  var byId = {}, catById = {};
  T.topics.forEach(function (t) { byId[t.id] = t; });
  T.cats.forEach(function (c) { catById[c.id] = c; });
  var SPECIAL = {};
  T.special.forEach(function (s) { SPECIAL[s.id] = Object.assign({ special: true }, s); });

  var AVA = PERSONA.img;
  function reducedMotion() {
    try { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function avaImg(src, cls) {
    return '<img class="tr-ava-img' + (cls ? ' ' + cls : '') + '" src="' + src + '" alt="" draggable="false" decoding="async">';
  }
  function avatarSvg(kind) {
    if (reducedMotion()) return avaImg(AVA.still);
    if (kind === 'live') return avaImg(AVA.idle, 'ava-idle') + avaImg(AVA.talk, 'ava-talk');
    return avaImg(AVA.idle);
  }
  function paintAvatars(root) {
    (root || document).querySelectorAll('[data-ava]').forEach(function (el) { if (!el.firstChild) el.innerHTML = avatarSvg(el.getAttribute('data-ava')); });
  }

  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd'); }
  var INDEX = {};
  T.topics.forEach(function (t) {
    var c = catById[t.c] || {};
    INDEX[t.id] = norm([t.vi, t.en, t.d, c.vi, c.en, (t.g || []).join(' '), (t.p || []).map(function (x) { return x.join(' '); }).join(' '), t.r ? t.r.t : ''].join(' '));
  });
  function rgba(hex, a) {
    var h = String(hex || '#8b5cf6').replace('#', '');
    if (h.length === 3) h = h.split('').map(function (x) { return x + x; }).join('');
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function colorVars(t) {
    var c = (t && (t.color || (catById[t.c] && catById[t.c].color))) || '#8b5cf6';
    return '--c:' + c + ';--cbg:' + rgba(c, 0.22) + ';--cbd:' + rgba(c, 0.38);
  }
  function lvOf(code) { return T.levels[code] || T.levels.A1; }
  function learnerLevel() {
    var lv = '';
    try { lv = (teacherContext && teacherContext.phase && teacherContext.phase.level) || ''; } catch (e) {}
    try { lv = lv || (profile && profile.level) || ''; } catch (e) {}
    lv = String(lv || 'A1').toUpperCase().slice(0, 2);
    return T.levels[lv] ? lv : 'A1';
  }
  function fits(t) { return lvOf(t.lv).n <= lvOf(learnerLevel()).n + 1; }

  function mixHtml(L, cur) {
    var info = L.info ? L.info(cur) : null;
    var txt = L.mix ? L.mix(cur) : '';
    if (!txt) return '';
    var bar = info && info.vi != null
      ? '<div class="tr-lvl-bar" aria-hidden="true"><span class="vi" style="width:' + info.vi + '%"></span><span class="en" style="width:' + (100 - info.vi) + '%"></span></div>'
      : '<div class="tr-lvl-steps" aria-hidden="true">' + L.LEVELS.filter(function (x) { return x.vi != null; }).map(function (x) {
        return '<span><i style="height:' + Math.max(4, x.vi) + '%"></i><small>' + esc(x.label) + '</small></span>'; }).join('') + '</div>';
    return bar + '<div class="tr-lvl-mix">' + esc(txt) + '</div>';
  }
  var LVL_TITLE = Lx('rm.lvl_aria');
  var detailFrom = 'topic';
  function renderLevels() {
    var L = window.LiveLevel; if (!L) return;
    var cur = L.get(), busy = liveActive();
    var info = (L.info ? L.info(cur) : L.LEVELS.filter(function (x) { return x.code === cur; })[0]) || {};
    var named = '<b>' + esc(info.label + ' · ' + (info.name || '')) + '</b>';
    document.querySelectorAll('.tr-lvl').forEach(function (box) {
      box.innerHTML = '<div class="tr-lvl-h">🎯 ' + LVL_TITLE + '</div><div class="tr-lvl-seg" role="radiogroup" aria-label="' + LVL_TITLE + '">'
        + L.LEVELS.map(function (x) {
          return '<button type="button" role="radio" aria-checked="' + (x.code === cur) + '" data-live-lv="' + x.code + '" class="' + (x.code === cur ? 'on' : '') + '"' + (busy ? ' disabled' : '') + ' title="' + esc(x.hint) + '">' + esc(x.label) + '</button>';
        }).join('') + '</div>' + mixHtml(L, cur)
        + teacherRowHtml(busy);
    });
    document.querySelectorAll('.tr-lvl-mini').forEach(function (box) {
      box.innerHTML = '<span>' + Lx('rm.lvl_head') + ' ' + named + ' · ' + Lx('rm.mix', { n: info.vi }) + (L.chosen && !L.chosen() ? ' ' + Lx('rm.mine') : '') + '</span>'
        + '<button type="button" data-lvl-change>' + Lx('rm.lvl_change') + '</button>';
    });
  }
  function goChangeLevel() {
    closeSheet('trDetail'); closeSheet('trCustom');
    var sheet = detailFrom === 'grammar' ? 'trGrammar' : 'trPicker';
    if (!$(sheet) || $(sheet).hidden) { if (sheet === 'trGrammar') openGrammar(); else openPicker(); }
    var box = $(sheet) && $(sheet).querySelector('.tr-lvl');
    if (box) { box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash'); try { box.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
  }
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-lvl-change]')) { goChangeLevel(); return; }
    var b = e.target.closest && e.target.closest('[data-live-lv]'); if (!b || b.disabled || !window.LiveLevel) return;
    window.LiveLevel.set(b.dataset.liveLv); renderLevels();
  });
  function renderTeacherLabels() {
    var a = document.querySelector('#trOpenTopics > b'); if (a) a.textContent = Lx('rm.topics_btn', { t: TEACHER_LOWER });
    var g = document.querySelector('#trOpenGrammar > b'); if (g) g.textContent = Lx('rm.grammar_btn', { t: TEACHER_LOWER });
  }
  function curVoice() { return TP ? TP.voiceOf(PERSONA.id) : PERSONA.voice; }
  function voiceVi(id, v) { var l = (TP && TP.VOICES[id]) || []; for (var i = 0; i < l.length; i++) if (l[i][0] === v) return l[i][1]; return ''; }
  function teacherRowHtml(busy) {
    var v = curVoice();
    return '<button type="button" class="tr-teach" data-teacher-open><span class="tr-teach-ava">' + avaImg(reducedMotion() ? AVA.still : AVA.idle) + '</span>'
      + '<span class="tr-teach-tx"><b>' + esc(Lx('rm.voice_row', { t: TEACHER, v: v })) + '</b><small>' + esc(voiceVi(PERSONA.id, v))
      + ' · ' + (busy ? Lx('rm.after_call') : Lx('rm.change_sub')) + '</small></span><span class="tr-teach-go">' + Lx('rm.change') + '</span></button>';
  }
  var vsWho = PERSONA.id;
  function ensureVoiceSheet() {
    if ($('trVoiceSheet')) return;
    var el = document.createElement('div');
    el.className = 'tr-sheet bottom'; el.id = 'trVoiceSheet'; el.hidden = true;
    el.setAttribute('data-no-swap', '');
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', Lx('rm.vs_aria'));
    el.innerHTML = '<div class="tr-dsheet" id="trVoiceIn"></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target === el || (e.target.closest && e.target.closest('[data-close]'))) { closeVoiceSheet(); return; }
      var who = e.target.closest && e.target.closest('[data-who]');
      if (who && !who.disabled) { vsWho = who.dataset.who; if (TP) TP.save(vsWho, TP.voiceOf(vsWho)); renderVoiceSheet(); return; }
      var pk = e.target.closest && e.target.closest('[data-voice]');
      if (pk && !pk.disabled && TP) { TP.save(vsWho, pk.dataset.voice); renderVoiceSheet(); return; }
    });
  }
  function renderVoiceSheet() {
    var busy = liveActive();
    var T2 = (TP && TP.TEACHERS) || {}, list = (TP && TP.VOICES[vsWho]) || [], cur = TP ? TP.voiceOf(vsWho) : '';
    var who = function (id, sub) {
      var p = T2[id] || {}, on = id === vsWho;
      return '<button type="button" class="tr-who' + (on ? ' on' : '') + '" data-who="' + id + '" role="radio" aria-checked="' + on + '"' + (busy ? ' disabled' : '') + '>'
        + '<span class="tr-who-ava"><img src="' + esc((p.img || {}).idle || '') + '" alt="" draggable="false"></span>'
        + '<span class="tr-who-tx"><b>' + esc(p.title || id) + '</b><small>' + sub + '</small></span><span class="tr-who-ck" aria-hidden="true">✓</span></button>';
    };
    $('trVoiceIn').innerHTML = '<div class="tr-grab" data-close></div>'
      + '<h3>' + esc(Lx('rm.vs_title')) + '</h3>'
      + '<p class="tr-d-desc">' + Lx('rm.vs_desc') + '</p>'
      + (busy ? '<div class="tr-d-tip">' + Lx('rm.vs_busy') + '</div>' : '')
      + '<div class="tr-whos" role="radiogroup" aria-label="' + esc(Lx('rm.vs_who')) + '">' + who('lily', Lx('rm.female', { n: TP ? TP.VOICES.lily.length : 14 })) + who('leo', Lx('rm.male', { n: TP ? TP.VOICES.leo.length : 16 })) + '</div>'
      + '<div class="tr-d-sec">' + esc(Lx('rm.voices_of', { t: (T2[vsWho] || {}).title || '' })) + ' <small>· ' + Lx('rm.tap_pick') + '</small></div>'
      + '<div class="tr-voices" role="radiogroup" aria-label="' + esc(Lx('rm.voices_aria')) + '">' + list.map(function (x) {
        var on = x[0] === cur;
        return '<div class="tr-voice' + (on ? ' on' : '') + '"><button type="button" class="tr-v-pick" data-voice="' + esc(x[0]) + '" role="radio" aria-checked="' + on + '"' + (busy ? ' disabled' : '') + '>'
          + '<span class="tr-v-dot" aria-hidden="true"></span><span class="tr-v-tx"><b>' + esc(x[0]) + '</b><small>' + esc(x[1]) + '</small></span></button></div>';
      }).join('') + '</div>'
      + '<div class="tr-d-tip">' + Lx('rm.vs_tip') + '</div>'
      + '<button type="button" class="tr-start" data-close>✓ ' + Lx('app.report.xong') + '</button>';
  }
  function openVoiceSheet() { ensureVoiceSheet(); vsWho = TP ? TP.get().id : PERSONA.id; renderVoiceSheet(); openSheet('trVoiceSheet'); $('trVoiceIn').scrollTop = 0; }
  function closeVoiceSheet() {
    closeSheet('trVoiceSheet');
    var now = TP ? TP.get() : PERSONA;
    if (now.id !== PERSONA.id) { try { location.reload(); } catch (e) {} return; }
    renderLevels();
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-teacher-open]')) openVoiceSheet(); });

  function favs() { return LS.get(K_FAV, []); }
  function isFav(id) { return favs().indexOf(id) >= 0; }
  function toggleFav(id) { var f = favs(), i = f.indexOf(id); if (i >= 0) f.splice(i, 1); else f.unshift(id); LS.set(K_FAV, f.slice(0, 60)); return i < 0; }
  function recents() { return LS.get(K_REC, []).filter(function (id) { return byId[id]; }); }
  function pushRecent(id) { var r = recents().filter(function (x) { return x !== id; }); r.unshift(id); LS.set(K_REC, r.slice(0, 12)); }
  function speak(text) {
    text = String(text || '').replace(/[…↗↘]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) return;
    try {
      var ss = window.speechSynthesis; if (!ss) return;
      ss.cancel();
      var U = window.SpeechSynthesisUtterance;
      var u = U ? new U(text) : { text: text };
      u.lang = 'en-US'; u.rate = 0.9; u.gender = PERSONA.id === 'leo' ? 'male' : 'female';
      ss.speak(u);
    } catch (e) {}
  }
  function badge(t) { return '<em class="tr-badge lv-' + esc(t.lv) + '">' + esc(t.lv) + '</em>'; }
  function seeded(seed) { return function () { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }; }

  var view = 'home', returnView = 'home';
  var pendingTopic = null, pendingFocus = '', current = null;
  var callState = 'idle', wasLive = false, timerStart = 0, timerId = 0, lastLevelAt = 0, speakingNow = false;
  var turns = [], partialYou = '', partialTeacher = '';

  function show(v) {
    view = v;
    ['home', 'lesson', 'call'].forEach(function (n) { var el = $('tr' + n.charAt(0).toUpperCase() + n.slice(1)); if (el) el.classList.toggle('hide', n !== v); });
    document.body.classList.toggle('tr-in-call', v === 'call');
    document.body.classList.toggle('tr-in-lesson', v === 'lesson');
    var fb = $('teacherFeedback');
    if (fb) { if (v === 'call') $('trCallFb').appendChild(fb); else if ($('teacherLesson')) $('teacherLesson').before(fb); }
    if (v === 'home') renderHome();
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function greeting() {
    var h = new Date().getHours();
    var g = h < 11 ? Lx('rm.greet_am') : h < 18 ? Lx('rm.greet_pm') : Lx('rm.greet_eve');
    var name = LS.get(K_NAME, '');
    return name ? g.replace(/ (☀️|🌤️|🌙)$/, ', ' + name + ' $1') : g;
  }
  function suggestions() {
    var out = [], seen = {};
    function add(id, tag) { var t = byId[id]; if (t && !seen[id] && out.length < 8) { seen[id] = 1; out.push({ t: t, tag: tag }); } }
    recents().slice(0, 2).forEach(function (id) { add(id, Lx('rm.recent')); });
    favs().slice(0, 2).forEach(function (id) { add(id, Lx('rm.fav')); });
    var d = new Date(), rnd = seeded(d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate());
    var pool = T.topics.filter(fits).slice().sort(function () { return rnd() - 0.5; });
    pool.forEach(function (t) { add(t.id, t.t === 'role' ? Lx('rm.kind_role') : Lx('rm.kind_talk')); });
    return out;
  }
  function renderHome() {
    renderTeacherLabels();
    if ($('trHello')) $('trHello').textContent = greeting();
    if ($('trStCalls')) $('trStCalls').textContent = String(LS.get(K_CALLS, 0));
    if ($('trStLevel')) $('trStLevel').textContent = learnerLevel();
    renderLevels();
    var nRole = T.topics.filter(function (t) { return t.t === 'role'; }).length;
    if ($('trCtaSub')) $('trCtaSub').textContent = Lx('rm.cta_sub') + ' · ' + Lx('rm.counts', { topics: T.topics.length, roles: nRole });
    var box = $('trSuggest');
    if (box) {
      box.innerHTML = suggestions().map(function (x) {
        return '<button class="tr-mini" data-id="' + esc(x.t.id) + '" style="' + colorVars(x.t) + '"><span class="tr-mini-ico">' + esc(x.t.i) + '</span>'
          + '<b>' + esc(x.t.vi) + '</b><small>' + esc(x.tag) + '</small>' + badge(x.t) + '</button>';
      }).join('') + '<button class="tr-mini more" data-more="1"><span class="tr-mini-ico">🧭</span><b>' + Lx('rm.see_all', { n: T.topics.length }) + '</b><small>' + Lx('rm.groups', { n: T.cats.length }) + '</small></button>';
    }
    var r = $('trResume');
    var l = null;
    try { l = teacherState && teacherState.lesson; } catch (e) {}
    if (r) {
      r.classList.toggle('hide', !l);
      if (l && $('trResumeSub')) $('trResumeSub').textContent = [l.topic, l.english_focus].filter(Boolean).join(' · ').slice(0, 90) || Lx('rm.resume_sub');
    }
  }
  function onContext(t) {
    t = t || {};
    var mem = t.memory || {};
    var due = Number(mem.due || 0) + ((t.due_reviews || []).length || 0);
    if ($('trStDue')) $('trStDue').textContent = String(due);
    var db = $('trDueBadge');
    if (db) { db.textContent = Lx('rm.due_n', { n: due }); db.classList.toggle('hide', !due); }
    if ($('trStMastered')) $('trStMastered').textContent = String(Number(mem.mastered || 0));
    if ($('trStLevel')) $('trStLevel').textContent = learnerLevel();
  }

  var SKILL = { vocabulary: Lx('rm.sk_vocab'), grammar: Lx('rm.sk_grammar'), listening: Lx('rm.sk_listen'), speaking: Lx('rm.sk_speak'), writing: Lx('rm.sk_write') };
  var TASK = {
    text: [Lx('rm.t_write'), Lx('rm.t_write_d', { t: TEACHER })],
    speak: [Lx('rm.sk_speak'), Lx('rm.t_speak_d', { t: TEACHER })],
    choice: [Lx('rm.t_choice'), Lx('rm.t_choice_d', { t: TEACHER })],
    repeat: [Lx('rm.t_repeat'), Lx('rm.t_repeat_d')],
    listen: [Lx('rm.t_listen'), Lx('rm.t_listen_d')]
  };
  var START_KINDS = ['start', 'review', 'reset', 'upgrade'];
  var sess = { steps: 0, answered: 0, good: 0, sum: 0 }, lessonNow = null;
  function scoreCls(n) { return n >= 80 ? 'ok' : n >= 50 ? 'mid' : 'bad'; }
  function skillOf(d) { return SKILL[String((d && d.skill) || '').toLowerCase()] || ''; }
  function renderSessStats() {
    if ($('trLsStep')) $('trLsStep').textContent = Lx('rm.step', { n: Math.max(1, sess.steps) });
    var box = $('trLsStats'); if (!box) return;
    var avg = sess.answered ? Math.round(sess.sum / sess.answered) : 0;
    box.innerHTML = sess.answered ? '<div class="tr-lst ' + scoreCls(Math.round(100 * sess.good / sess.answered)) + '"><b>' + sess.good + '/' + sess.answered + '</b><small>' + Lx('rm.correct') + '</small></div>'
      + '<div class="tr-lst ' + scoreCls(avg) + '"><b>' + avg + '</b><small>' + Lx('rm.avg') + '</small></div>'
      + '<div class="tr-lst"><b>' + sess.answered + '</b><small>' + Lx('rm.done') + '</small></div>' : '';
  }
  function feedbackHtml(d, input) {
    var c = d.correction || {};
    var score = Number(d.score);
    var hasScore = isFinite(score) && d.score !== '' && d.score != null;
    if (!d.result && !c.has_error && !hasScore) return '';
    var cls = c.has_error ? (hasScore && score >= 80 ? 'mid' : 'bad') : (hasScore ? scoreCls(score) : 'ok');
    var verdict = c.has_error ? (cls === 'mid' ? Lx('rm.fb_near') : Lx('rm.fb_err'))
      : (hasScore && score < 80 ? Lx('rm.fb_weak') : Lx('rm.fb_good'));
    var pct = hasScore ? Math.max(0, Math.min(100, Math.round(score))) : 100;
    return '<div class="tr-fb ' + cls + '">'
      + '<div class="tr-fb-h">' + (hasScore ? '<span class="tr-score" data-p="' + pct + '"><b>' + Math.round(score) + '</b><small>/100</small></span>' : '<span class="tr-score ico" data-p="100"><b>' + (c.has_error ? '✏️' : '✓') + '</b></span>')
      + '<span class="tr-fb-t"><b><i class="tr-n">1</i>' + Lx('rm.fb_title') + '</b><small>' + verdict + '</small></span></div>'
      + '<div class="tr-fb-body">'
      + (input ? '<div class="tr-fb-you"><small>' + Lx('rm.you_answered') + '</small>' + esc(String(input).slice(0, 400)) + '</div>' : '')
      + (d.result ? '<p>' + esc(d.result) + '</p>' : '')
      + (c.has_error ? '<div class="tr-fix"><div class="w"><i>✗</i><span>' + esc(c.wrong || '') + '</span></div><div class="r"><i>✓</i><span>' + esc(c.correct || '') + '</span></div>' + (c.explanation ? '<p>' + esc(c.explanation) + '</p>' : '') + '</div>' : '')
      + '</div></div>';
  }
  function lessonHtml(d, n) {
    var ex = d.examples || [];
    return '<div class="tr-say"><span class="tr-say-ava tr-ava" data-ava></span><div class="tr-bubble"><small>' + TEACHER + '</small>' + esc(d.teacher_message_vi || '') + '</div></div>'
      + ((d.explanation_vi || d.english_focus || ex.length) ? '<div class="tr-blk"><div class="tr-blk-h"><i class="tr-n">' + n + '</i>' + Lx('rm.lesson') + (skillOf(d) ? '<em>' + esc(skillOf(d)) + '</em>' : '') + '</div>'
        + (d.explanation_vi ? '<p class="tr-expl">' + esc(d.explanation_vi) + '</p>' : '')
        + (d.english_focus ? '<button class="tr-focus" data-lsay="f"><span><small>' + Lx('rm.focus') + '</small><b>' + esc(d.english_focus) + '</b></span><i class="tr-spk">🔊</i></button>' : '')
        + (ex.length ? '<div class="tr-sub-h">' + Lx('rm.examples') + ' <small>· ' + Lx('rm.tap_hear') + '</small></div>' + ex.map(function (x, i) { return '<button class="tr-phrase" data-lsay="' + i + '"><i class="tr-spk">🔊</i><span><b>' + esc(x) + '</b></span></button>'; }).join('') : '')
        + '</div>' : '');
  }
  function taskHtml(d, n) {
    var tt = TASK[d.task_type] || TASK.text;
    return '<div class="tr-blk-h"><i class="tr-n">' + n + '</i>' + Lx('rm.your_task') + '<em>' + tt[0] + '</em></div>'
      + '<div class="tr-task-text">' + esc(d.task || '') + '</div><div class="tr-task-hint"><i>💡</i><span>' + esc(tt[1]) + '</span></div>';
  }
  function paintRings(root) {
    (root || document).querySelectorAll('.tr-score[data-p]').forEach(function (el) { el.style.setProperty('--p', el.getAttribute('data-p')); });
  }
  function tidyProgress() {
    var p = $('teacherProgress'); if (!p) return;
    var lines = p.innerHTML.split(/<br\s*\/?>/i).map(function (x) { return x.trim(); }).filter(Boolean);
    p.innerHTML = lines.map(function (x) { return '<span class="tr-pg">' + x + '</span>'; }).join('');
  }
  function applyAnswerUi(d) {
    var choice = d.task_type === 'choice' && (d.choices || []).length;
    ['teacherAnswer', 'teacherAnswerLabel', 'teacherSubmit'].forEach(function (id) { if ($(id)) $(id).classList.toggle('hide', !!choice); });
    var rec = $('teacherRecord');
    if (rec && !rec.classList.contains('hide') && !liveActive()) rec.textContent = Lx('rm.talk_to', { t: TEACHER });
    var cont = $('teacherContinue');
    if (cont) {
      cont.classList.toggle('primary', !!d.finished);
      cont.classList.toggle('tr-skip', !d.finished);
      cont.textContent = d.finished ? Lx('tc.next_step') : Lx('rm.skip');
    }
    var ans = $('teacherAnswer'); if (ans) ans.readOnly = false;
  }
  function renderLesson(d, kind, input) {
    lessonNow = d;
    var answered = kind === 'answer';
    var fbHtml = answered ? feedbackHtml(d, input) : '';
    if ($('teacherFeedback')) $('teacherFeedback').innerHTML = fbHtml;
    var keepAudio = $('teacherLesson').querySelector('audio');
    $('teacherLesson').innerHTML = lessonHtml(d, fbHtml ? '2' : '1');
    if (keepAudio) $('teacherLesson').appendChild(keepAudio);
    $('trTask').innerHTML = taskHtml(d, fbHtml ? '3' : '2');
    $('trTaskBox').classList.remove('hide');
    paintAvatars($('teacherLesson'));
    paintRings($('teacherFeedback'));
    tidyProgress();
    if ($('trLsSub')) $('trLsSub').textContent = [d.topic, skillOf(d).replace(/^\S+\s/, '')].filter(Boolean).join(' · ').slice(0, 80) || Lx('rm.lesson_sub', { t: TEACHER });
    applyAnswerUi(d);
    renderSessStats();
  }
  function onLessonData(d, kind, input) {
    if (!d) return;
    if (START_KINDS.indexOf(kind) >= 0) sess = { steps: 0, answered: 0, good: 0, sum: 0 };
    sess.steps++;
    if (kind === 'answer') {
      var sc = Number(d.score) || 0, err = !!(d.correction && d.correction.has_error);
      sess.answered++; sess.sum += sc; if (!err && sc >= 60) sess.good++;
    }
    if (view !== 'lesson') show('lesson');
    renderLesson(d, kind, input);
    try { (kind === 'answer' && $('teacherFeedback').innerHTML ? $('teacherFeedback') : $('trLesson')).scrollIntoView({ block: 'start' }); } catch (e) {}
  }
  function onLessonError(kind) {
    if (kind === 'answer') { var a = $('teacherAnswer'); if (a) a.readOnly = false; return; }
    $('teacherLesson').innerHTML = '<div class="tr-err"><span class="tr-err-ico">😕</span><b>' + Lx('rm.load_fail') + '</b><small>' + Lx('rm.load_hint') + '</small><button class="primary" id="trLsRetry">' + Lx('rm.retry') + '</button></div>';
    $('trLsRetry').onclick = function () { var l = null; try { l = teacherState.lesson; } catch (e) {} $(l ? 'teacherContinue' : 'teacherStart').click(); };
    if (lessonNow) $('trTaskBox').classList.add('hide');
  }
  function resumeLesson() {
    var d = null;
    try { d = teacherState.lesson; } catch (e) {}
    show('lesson');
    if (!d) return;
    if (!sess.steps) sess.steps = 1;
    ['teacherAnswer', 'teacherAnswerLabel', 'teacherSubmit', 'teacherContinue'].forEach(function (id) { $(id).classList.remove('hide'); });
    $('teacherRecord').classList.toggle('hide', d.task_type !== 'speak');
    try { renderTeacherChoices(); } catch (e) {}
    renderLesson(d, 'resume', '');
  }
  function typingHtml(title, sub, skeleton) {
    return '<div class="tr-typing"><span class="tr-mini-ava tr-ava" data-ava></span><span class="tr-typing-t"><b>' + title + '</b><small>' + sub + '</small></span><span class="tr-dots"><i></i><i></i><i></i></span></div>'
      + (skeleton ? '<div class="tr-skel"><i></i><i class="m"></i><i class="s"></i></div>' : '');
  }
  function onLessonStep(kind) {
    if (view !== 'lesson') show('lesson');
    var p = $('teacherProgress'); if (p) p.innerHTML = '';
    if (kind === 'answer') {
      $('teacherFeedback').innerHTML = typingHtml(Lx('rm.grading', { t: TEACHER }), Lx('rm.wait'), false);
      paintAvatars($('teacherFeedback'));
      var a = $('teacherAnswer'); if (a) a.readOnly = true;
      try { $('teacherFeedback').scrollIntoView({ block: 'start' }); } catch (e) {}
      return;
    }
    $('teacherFeedback').innerHTML = '';
    $('trTaskBox').classList.add('hide');
    $('teacherLesson').innerHTML = typingHtml(Lx('rm.composing', { t: TEACHER }), Lx('rm.composing_d'), true);
    paintAvatars($('teacherLesson'));
  }
  function lessonSay(e) {
    var b = e.target.closest && e.target.closest('[data-lsay]'); if (!b || !lessonNow) return;
    var k = b.dataset.lsay;
    speak(k === 'f' ? lessonNow.english_focus : (lessonNow.examples || [])[+k]);
    b.classList.add('said'); setTimeout(function () { b.classList.remove('said'); }, 900);
  }

  var F = { cat: 'all', q: '', fit: false, kind: '' };
  function ensurePicker() {
    if ($('trPicker')) return;
    var nRole = T.topics.filter(function (t) { return t.t === 'role'; }).length;
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="tr-sheet full" id="trPicker" hidden role="dialog" aria-label="' + esc(Lx('rm.picker_title')) + '"><div class="tr-sheet-in">'
      + '<header class="tr-ph"><button class="tr-back" data-close aria-label="' + esc(Lx('rm.close')) + '">‹</button><div><b>' + Lx('rm.picker_title') + '</b><small>' + Lx('rm.counts', { topics: T.topics.length, roles: nRole }) + '</small></div></header>'
      + '<div class="tr-lvl tr-lvl-top"></div>'
      + '<label class="tr-search"><span>🔍</span><input id="trQ" type="search" placeholder="' + esc(Lx('rm.search_ph')) + '" autocomplete="off"><button id="trQx" class="tr-qx" hidden aria-label="' + esc(Lx('rm.clear')) + '">✕</button></label>'
      + '<div class="tr-cats" id="trCats"></div>'
      + '<div class="tr-filters"><button class="tr-tog" id="trFit"></button><button class="tr-tog" data-kind="role">' + Lx('rm.kind_role') + '</button><button class="tr-tog" data-kind="talk">' + Lx('rm.kind_talk') + '</button></div>'
      + '<div class="tr-plist" id="trList"></div>'
      + '</div></div>'
      + '<div class="tr-sheet bottom" id="trDetail" hidden role="dialog"><div class="tr-dsheet" id="trDetailIn"></div></div>'
      + '<div class="tr-sheet bottom" id="trCustom" hidden role="dialog"><div class="tr-dsheet">'
      + '<div class="tr-grab"></div><h3>' + Lx('rm.your_topic') + '</h3><p class="tr-d-desc">' + Lx('rm.your_topic_d') + '</p>'
      + '<textarea id="trCuText" maxlength="160" placeholder="' + esc(Lx('rm.topic_ph')) + '"></textarea>'
      + '<label class="tr-check"><input type="checkbox" id="trCuRole"><span>' + esc(Lx('rm.want_role', { t: TEACHER })) + '</span></label>'
      + '<div id="trCuRoleBox" class="tr-cu-role" hidden><input id="trCuTeacher" maxlength="120" placeholder="' + esc(Lx('rm.role_ph', { t: TEACHER })) + '"><input id="trCuMe" maxlength="100" placeholder="' + esc(Lx('rm.me_ph')) + '"></div>'
      + '<div class="tr-lvl-mini"></div>'
      + '<button class="tr-start" id="trCuStart">' + esc(Lx('rm.start_call', { t: TEACHER })) + '</button><div class="tr-d-tip" id="trCuErr"></div>'
      + '</div></div>';
    while (wrap.firstChild) document.body.appendChild(wrap.firstChild);
    renderLevels();

    $('trQ').addEventListener('input', function () { F.q = this.value; $('trQx').hidden = !this.value; renderList(); });
    $('trQx').onclick = function (e) { e.preventDefault(); $('trQ').value = ''; F.q = ''; this.hidden = true; renderList(); };
    $('trFit').onclick = function () { F.fit = !F.fit; renderFilters(); renderList(); };
    document.querySelectorAll('#trPicker [data-kind]').forEach(function (b) {
      b.onclick = function () { F.kind = F.kind === b.dataset.kind ? '' : b.dataset.kind; renderFilters(); renderList(); };
    });
    $('trList').addEventListener('click', function (e) {
      var b = e.target.closest('[data-id]'); if (!b) return;
      pick(b.dataset.id);
    });
    ['trPicker', 'trDetail', 'trCustom'].forEach(function (id) {
      var el = $(id);
      el.addEventListener('click', function (e) { if (e.target === el || e.target.closest('[data-close]')) closeSheet(id); });
    });
    $('trCuRole').onchange = function () { $('trCuRoleBox').hidden = !this.checked; };
    $('trCuStart').onclick = function () {
      var text = $('trCuText').value.trim();
      if (text.length < 2) { $('trCuErr').textContent = Lx('rm.need_topic'); return; }
      var role = $('trCuRole').checked;
      var t = { id: '__custom', custom: true, i: '✍️', vi: text, en: text, t: role ? 'role' : 'talk', g: [], p: [],
        r: role ? { t: $('trCuTeacher').value.trim() || 'the other person in this situation', l: $('trCuMe').value.trim() || 'themselves', s: text } : null };
      LS.set('vz_tr_custom_last', text);
      startCall(t);
    };
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if ($('trVoiceSheet') && !$('trVoiceSheet').hidden) { closeVoiceSheet(); return; }
      ['trLevelSheet', 'trCustom', 'trDetail', 'trGrammar', 'trPicker'].some(function (id) { if ($(id) && !$(id).hidden) { closeSheet(id); return true; } return false; });
    });
  }
  function openSheet(id) { $(id).hidden = false; document.body.classList.add('tr-noscroll'); }
  function closeSheet(id) {
    if ($(id)) $(id).hidden = true;
    if (!['trPicker', 'trDetail', 'trCustom', 'trGrammar', 'trLevelSheet', 'trVoiceSheet'].some(function (x) { return $(x) && !$(x).hidden; })) document.body.classList.remove('tr-noscroll');
  }
  function back() {
    var panel = $('panel-teacher'); if (!panel || panel.classList.contains('hide')) return false;
    var top = ['trVoiceSheet', 'trLevelSheet', 'trCustom', 'trDetail', 'trGrammar', 'trPicker'].filter(function (id) { return $(id) && !$(id).hidden; })[0];
    if (top === 'trVoiceSheet') { closeVoiceSheet(); return true; }
    if (top) { closeSheet(top); return true; }
    if (view === 'call') {
      if (callState === 'ending') return true;
      if (['connecting', 'live', 'reconnecting'].indexOf(callState) >= 0) {
        var ask = window.AppWebView && AppWebView.showConfirm;
        if (ask) AppWebView.showConfirm(Lx('rm.end_call_q', { t: TEACHER }), function (ok) { if (ok) $('trCtlEnd').click(); });
        else if (window.confirm(Lx('rm.end_call_q', { t: TEACHER }))) $('trCtlEnd').click();
        return true;
      }
      if ($('trCallBack') && !$('trCallBack').classList.contains('hide')) { $('trCallBack').click(); return true; }
      callState = 'idle'; show('home'); return true;
    }
    if (view === 'lesson') { show('home'); return true; }
    return false;
  }
  function closeAllSheets() { ['trCustom', 'trDetail', 'trGrammar', 'trPicker', 'trLevelSheet', 'trVoiceSheet'].forEach(closeSheet); }
  function renderCats() {
    var chips = [['all', Lx('rm.all_cat')], ['fav', Lx('rm.fav')], ['recent', Lx('rm.recent')]].concat(T.cats.map(function (c) { return [c.id, c.i + ' ' + c.vi]; }));
    $('trCats').innerHTML = chips.map(function (c) { return '<button class="tr-cat' + (F.cat === c[0] ? ' on' : '') + '" data-cat="' + c[0] + '">' + esc(c[1]) + '</button>'; }).join('');
    $('trCats').querySelectorAll('[data-cat]').forEach(function (b) {
      b.onclick = function () { F.cat = b.dataset.cat; renderCats(); renderList(); try { b.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) {} };
    });
  }
  function renderFilters() {
    $('trFit').textContent = Lx('rm.fit', { level: learnerLevel() });
    $('trFit').classList.toggle('on', F.fit);
    document.querySelectorAll('#trPicker [data-kind]').forEach(function (b) { b.classList.toggle('on', F.kind === b.dataset.kind); });
  }
  function card(t) {
    var c = catById[t.c] || {};
    return '<button class="tr-tcard" data-id="' + esc(t.id) + '" style="' + colorVars(t) + '">'
      + (isFav(t.id) ? '<span class="tr-favmark">★</span>' : '')
      + '<span class="tr-tc-ico">' + esc(t.i) + '</span><b>' + esc(t.vi) + '</b><small>' + esc(t.en) + '</small>'
      + '<span class="tr-tc-meta">' + badge(t) + '<em class="tr-badge">' + (t.t === 'role' ? Lx('rm.kind_role') : Lx('rm.kind_talk')) + '</em></span>'
      + '<span class="sr-only">' + esc(c.vi || '') + '</span></button>';
  }
  function renderList() {
    var q = norm(F.q).trim();
    var list = T.topics.filter(function (t) {
      if (F.fit && !fits(t)) return false;
      if (F.kind && t.t !== F.kind) return false;
      if (F.cat === 'fav' && !isFav(t.id)) return false;
      if (F.cat !== 'all' && F.cat !== 'fav' && F.cat !== 'recent' && t.c !== F.cat) return false;
      if (q && q.split(/\s+/).some(function (w) { return INDEX[t.id].indexOf(w) < 0; })) return false;
      return true;
    });
    var html = '';
    var plain = !q && F.cat === 'all' && !F.fit && !F.kind;
    if (plain) {
      html += '<div class="tr-specials">' + T.special.map(function (s) {
        return '<button class="tr-spec" data-id="' + esc(s.id) + '"><i>' + esc(s.i) + '</i><span><b>' + esc(s.vi) + '</b><small>' + esc(s.d) + '</small></span></button>';
      }).join('') + '</div>';
    }
    if (F.cat === 'recent') {
      var rec = recents().map(function (id) { return byId[id]; }).filter(function (t) { return list.indexOf(t) >= 0; });
      html += rec.length ? '<div class="tr-grid">' + rec.map(card).join('') + '</div>' : '<div class="tr-empty">' + Lx('rm.no_recent') + '<br>' + Lx('rm.no_recent_2') + '</div>';
    } else if (!list.length) {
      html += '<div class="tr-empty">' + (F.cat === 'fav' && !q ? Lx('rm.no_fav') + '<br>' + Lx('rm.no_fav_2') : Lx('rm.no_match') + '<br>' + Lx('rm.try_other') + ' <button class="tr-link" data-id="__custom">' + Lx('rm.custom_link') + '</button>') + '</div>';
    } else {
      T.cats.forEach(function (c) {
        var items = list.filter(function (t) { return t.c === c.id; });
        if (!items.length) return;
        html += '<div class="tr-group-h" style="--c:' + c.color + '"><span class="tr-gdot"></span>' + esc(c.i + ' ' + c.vi) + ' <small>' + items.length + '</small></div><div class="tr-grid">' + items.map(card).join('') + '</div>';
      });
    }
    $('trList').innerHTML = html;
  }
  function openPicker() {
    ensurePicker();
    renderCats(); renderFilters(); renderList(); renderLevels();
    openSheet('trPicker');
    $('trList').scrollTop = 0;
  }
  function pick(id) {
    if (id === '__custom') { ensurePicker(); detailFrom = 'topic'; renderLevels(); $('trCuText').value = LS.get('vz_tr_custom_last', ''); $('trCuErr').textContent = ''; openSheet('trCustom'); setTimeout(function () { try { $('trCuText').focus(); } catch (e) {} }, 250); return; }
    if (id === '__random') {
      var pool = T.topics.filter(fits); var t = pool[Math.floor(Math.random() * pool.length)] || T.topics[0];
      openDetail(t.id, true); return;
    }
    if (id === '__free' || id === '__review') { startCall(SPECIAL[id]); return; }
    openDetail(id);
  }
  function openDetail(id, surprise) {
    ensurePicker();
    var t = byId[id]; if (!t) return;
    detailFrom = 'topic';
    var c = catById[t.c] || {};
    var lv = lvOf(t.lv);
    var role = t.t === 'role' && t.r;
    var h = '<div class="tr-grab" data-close></div>'
      + '<div class="tr-d-hero" style="' + colorVars(t) + '"><span class="tr-d-ico">' + esc(t.i) + '</span>'
      + (surprise ? '<span class="tr-d-surprise">' + Lx('rm.surprise') + '</span>' : '')
      + '<button class="tr-fav" id="trFavBtn" aria-label="' + esc(Lx('rm.fav_aria')) + '">' + (isFav(t.id) ? '★' : '☆') + '</button></div>'
      + '<div class="tr-d-cat" style="color:' + esc(c.color || '#a78bfa') + '">' + esc((c.i || '') + ' ' + (c.vi || '')) + '</div>'
      + '<h3>' + esc(t.vi) + '</h3><div class="tr-d-en">' + esc(t.en) + '</div>'
      + '<div class="tr-badges"><em class="lv-' + esc(t.lv) + '">' + esc(t.lv + ' · ' + lv.vi) + '</em><em>' + (role ? Lx('rm.kind_role') : Lx('rm.kind_talk')) + '</em><em>' + Lx('rm.minutes', { n: '15–20' }) + '</em></div>'
      + resumeHtml(t)
      + '<p class="tr-d-desc">' + esc(t.d) + '</p>'
      + (role ? '<div class="tr-d-role"><div><small>' + (PERSONA.id === 'leo' ? '👨‍🏫' : '👩‍🏫') + ' ' + esc(Lx('rm.plays', { t: TEACHER })) + '</small><b>' + esc(role.t) + '</b></div><div><small>' + Lx('rm.you_are') + '</small><b>' + esc(role.l) + '</b></div></div>' : '')
      + ((t.g || []).length ? '<div class="tr-d-sec">' + Lx('rm.goals') + '</div><ul class="tr-d-goals">' + t.g.map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul>' : '')
      + ((t.p || []).length ? '<div class="tr-d-sec">' + Lx('rm.good_phrases') + ' <small>· ' + Lx('rm.tap_hear') + '</small></div>' + t.p.map(function (p, i) {
        return '<button class="tr-phrase" data-say="' + i + '"><span><b>' + esc(p[0]) + '</b><small>' + esc(p[1]) + '</small></span><i>🔊</i></button>';
      }).join('') : '')
      + moreHtml(t)
      + '<div class="tr-d-tip">' + esc(Lx('rm.talk_tip', { t: TEACHER })) + '</div>'
      + '<div class="tr-lvl-mini"></div>'
      + '<button class="tr-start" id="trDetailStart">' + esc(Lx('rm.start_call', { t: TEACHER })) + '</button>';
    $('trDetailIn').innerHTML = h;
    renderLevels();
    $('trDetailIn').querySelectorAll('[data-say]').forEach(function (b) { b.onclick = function () { speak(t.p[+b.dataset.say][0]); b.classList.add('said'); setTimeout(function () { b.classList.remove('said'); }, 900); }; });
    $('trFavBtn').onclick = function () { var on = toggleFav(t.id); this.textContent = on ? '★' : '☆'; this.classList.toggle('on', on); if (!$('trPicker').hidden) renderList(); renderHome(); };
    bindMore();
    $('trDetailStart').onclick = function () { startCall(t); };
    openSheet('trDetail');
    $('trDetailIn').scrollTop = 0;
  }

  var G = window.TEACHER_GRAMMAR || { levels: [], topics: [] };
  var grById = {}, grLevel = {}, GINDEX = {};
  var K_GREC = 'vz_tr_gram_recent_v1', K_GLV = 'vz_tr_gram_lv_v1';
  var GF = { lv: '', q: '' };
  G.levels.forEach(function (l) { grLevel[l.code] = l; });
  G.topics.forEach(function (t) {
    if (byId[t.id]) return;
    t.gram = true; t.t = 'talk'; t.color = (grLevel[t.lv] || {}).color || '#8b5cf6';
    grById[t.id] = t;
    GINDEX[t.id] = norm([t.vi, t.en, t.d, t.f, t.lv, (t.g || []).join(' '), (t.p || []).map(function (x) { return x.join(' '); }).join(' ')].join(' '));
  });
  function grRecents() { return LS.get(K_GREC, []).filter(function (id) { return grById[id]; }); }
  function grPushRecent(id) { var r = grRecents().filter(function (x) { return x !== id; }); r.unshift(id); LS.set(K_GREC, r.slice(0, 8)); }
  function grDefaultLv() {
    var lv = LS.get(K_GLV, '');
    if (!grLevel[lv]) { try { lv = (window.LiveLevel && window.LiveLevel.get()) || ''; } catch (e) { lv = ''; } }
    if (!grLevel[lv]) lv = learnerLevel();
    return grLevel[lv] ? lv : 'A1';
  }
  function ensureGrammar() {
    ensurePicker();
    if ($('trGrammar')) return;
    var wrap = document.createElement('div');
    wrap.innerHTML = '<div class="tr-sheet full" id="trGrammar" hidden role="dialog" aria-label="' + esc(Lx('rm.grammar_btn', { t: TEACHER_LOWER })) + '"><div class="tr-sheet-in">'
      + '<header class="tr-ph"><button class="tr-back" data-close aria-label="' + esc(Lx('rm.close')) + '">‹</button><div><b>' + Lx('rm.g_title') + '</b><small>' + esc(Lx('rm.g_counts', { n: G.topics.length, t: TEACHER })) + '</small></div></header>'
      + '<div class="tr-lvl tr-lvl-top"></div>'
      + '<label class="tr-search"><span>🔍</span><input id="trGQ" type="search" placeholder="' + esc(Lx('rm.g_search_ph')) + '" autocomplete="off"><button id="trGQx" class="tr-qx" hidden aria-label="' + esc(Lx('rm.clear')) + '">✕</button></label>'
      + '<div class="tr-cats" id="trGLv" role="tablist" aria-label="' + esc(Lx('rm.g_aria')) + '"></div>'
      + '<div class="tr-plist" id="trGList"></div>'
      + '</div></div>';
    document.body.insertBefore(wrap.firstChild, $('trDetail'));
    var el = $('trGrammar');
    el.addEventListener('click', function (e) { if (e.target === el || e.target.closest('[data-close]')) closeSheet('trGrammar'); });
    $('trGQ').addEventListener('input', function () { GF.q = this.value; $('trGQx').hidden = !this.value; renderGrammar(); });
    $('trGQx').onclick = function (e) { e.preventDefault(); $('trGQ').value = ''; GF.q = ''; this.hidden = true; renderGrammar(); };
    $('trGList').addEventListener('click', function (e) { var b = e.target.closest('[data-gid]'); if (b) openGrammarDetail(b.dataset.gid); });
  }
  function renderGrammarTabs() {
    var tabs = G.levels.map(function (l) { return [l.code, l.code + ' · ' + l.vi]; });
    if (grRecents().length) tabs.unshift(['recent', Lx('rm.recent')]);
    $('trGLv').innerHTML = tabs.map(function (x) {
      var on = GF.lv === x[0];
      return '<button class="tr-cat' + (on ? ' on' : '') + '" role="tab" aria-selected="' + on + '" data-glv="' + x[0] + '">' + esc(x[1]) + '</button>';
    }).join('');
    $('trGLv').querySelectorAll('[data-glv]').forEach(function (b) {
      b.onclick = function () {
        GF.lv = b.dataset.glv; if (GF.lv !== 'recent') LS.set(K_GLV, GF.lv);
        renderGrammarTabs(); renderGrammar(); $('trGList').scrollTop = 0;
      };
    });
    var on = $('trGLv').querySelector('.on'); if (on) { try { on.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) {} }
  }
  function grCard(t) {
    return '<button class="tr-tcard tr-gcard" data-gid="' + esc(t.id) + '" style="' + colorVars(t) + '">'
      + '<span class="tr-tc-ico">' + esc(t.i) + '</span><b>' + esc(t.vi) + '</b><small>' + esc(t.en) + '</small>'
      + '<span class="tr-tc-meta">' + badge(t) + '<em class="tr-badge">' + Lx('rm.g_badge') + '</em></span></button>';
  }
  function renderGrammar() {
    var q = norm(GF.q).trim(), html = '';
    if (q) {
      var pool = G.topics.filter(function (t) { return grById[t.id]; });
      var hits = pool.filter(function (t) { return GINDEX[t.id].indexOf(q) >= 0; });
      if (!hits.length) hits = pool.filter(function (t) { return q.split(/\s+/).every(function (w) { return GINDEX[t.id].indexOf(w) >= 0; }); });
      html = hits.length ? '<div class="tr-grid">' + hits.map(grCard).join('') + '</div>'
        : '<div class="tr-empty">' + Lx('rm.g_none') + '<br>' + Lx('rm.g_none_2') + '</div>';
    } else if (GF.lv === 'recent') {
      html = '<div class="tr-grid">' + grRecents().map(function (id) { return grCard(grById[id]); }).join('') + '</div>';
    } else {
      var l = grLevel[GF.lv] || G.levels[0] || { code: 'A1', vi: '', color: '#8b5cf6' };
      var items = G.topics.filter(function (t) { return grById[t.id] && t.lv === l.code; });
      html = '<div class="tr-group-h" style="--c:' + esc(l.color) + '"><span class="tr-gdot"></span>' + esc(l.code + ' · ' + l.vi) + ' <small>' + Lx('rm.g_topics_n', { n: items.length }) + '</small></div>'
        + '<div class="tr-g-note">' + esc(Lx('rm.g_note', { t: TEACHER })) + '</div>'
        + '<div class="tr-grid">' + items.map(grCard).join('') + '</div>';
    }
    $('trGList').innerHTML = html;
  }
  function openGrammar(lv) {
    ensureGrammar();
    GF.lv = grLevel[lv] ? lv : (GF.lv || grDefaultLv());
    renderGrammarTabs(); renderGrammar(); renderLevels();
    openSheet('trGrammar');
    $('trGList').scrollTop = 0;
  }
  function openGrammarDetail(id) {
    ensureGrammar();
    var t = grById[id]; if (!t) return;
    detailFrom = 'grammar';
    var l = grLevel[t.lv] || {};
    var h = '<div class="tr-grab" data-close></div>'
      + '<div class="tr-d-hero" style="' + colorVars(t) + '"><span class="tr-d-ico">' + esc(t.i) + '</span></div>'
      + '<div class="tr-d-cat" style="color:' + esc(t.color) + '">' + Lx('rm.g_badge') + ' · ' + esc(t.lv + ' ' + (l.vi || '')) + '</div>'
      + '<h3>' + esc(t.vi) + '</h3><div class="tr-d-en">' + esc(t.en) + '</div>'
      + '<div class="tr-badges"><em class="lv-' + esc(t.lv) + '">' + esc(t.lv + ' · ' + (l.vi || '')) + '</em><em>' + Lx('rm.g_teach') + '</em><em>' + Lx('rm.minutes', { n: '15–20' }) + '</em></div>'
      + resumeHtml(t)
      + '<p class="tr-d-desc">' + esc(t.d) + '</p>'
      + (t.f ? '<div class="tr-d-sec">' + Lx('rm.g_form') + '</div><div class="tr-g-form">' + String(t.f).split('\n').map(esc).join('<br>') + '</div>' : '')
      + ((t.g || []).length ? '<div class="tr-d-sec">' + Lx('rm.goals') + '</div><ul class="tr-d-goals">' + t.g.map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul>' : '')
      + ((t.p || []).length ? '<div class="tr-d-sec">' + Lx('rm.g_examples') + ' <small>· ' + Lx('rm.tap_hear') + '</small></div>' + t.p.map(function (p, i) {
        return '<button class="tr-phrase" data-say="' + i + '"><span><b>' + esc(p[0]) + '</b><small>' + esc(p[1]) + '</small></span><i>🔊</i></button>';
      }).join('') : '')
      + moreHtml(t)
      + ((t.m || []).length ? '<div class="tr-d-sec">' + Lx('rm.g_mistakes') + '</div><ul class="tr-g-mis">' + t.m.map(function (m) {
        return '<li><s>' + esc(m[0]) + '</s><b>✓ ' + esc(m[1]) + '</b></li>';
      }).join('') + '</ul>' : '')
      + '<div class="tr-d-tip">' + esc(Lx('rm.g_tip', { t: TEACHER })) + '</div>'
      + '<div class="tr-lvl-mini"></div>'
      + '<button class="tr-start" id="trDetailStart">' + esc(Lx('rm.g_start', { t: TEACHER })) + '</button>';
    $('trDetailIn').innerHTML = h;
    renderLevels();
    $('trDetailIn').querySelectorAll('[data-say]').forEach(function (b) { b.onclick = function () { speak(t.p[+b.dataset.say][0]); b.classList.add('said'); setTimeout(function () { b.classList.remove('said'); }, 900); }; });
    bindMore();
    $('trDetailStart').onclick = function () { startCall(t); };
    openSheet('trDetail');
    $('trDetailIn').scrollTop = 0;
  }

  function payload(t) {
    if (!t || t.special) return null;
    if (t.gram) {
      return {
        id: t.id, title: t.en || t.vi, title_vi: t.vi, kind: 'grammar',
        teacher_role: '', learner_role: '', scene: '',
        structure: String(t.f || '').split('\n').join(' | '),
        goals: (t.g || []).slice(0, 4), phrases: (t.p || []).map(function (x) { return x[0]; }).slice(0, 6),
        mistakes: (t.m || []).map(function (x) { return x[0] + ' → ' + x[1]; }).slice(0, 4),
        level: t.lv || '', category: 'Grammar', custom: false
      };
    }
    var role = t.t === 'role' && t.r;
    var c = catById[t.c] || {};
    return {
      id: t.id, title: t.en || t.vi, title_vi: t.vi, kind: role ? 'roleplay' : 'talk',
      teacher_role: role ? role.t : '', learner_role: role ? role.l : '', scene: role ? (role.s || '') : '',
      goals: (t.g || []).slice(0, 4), phrases: (t.p || []).map(function (x) { return x[0]; }).slice(0, 6),
      level: t.lv || '', category: c.en || '', custom: !!t.custom
    };
  }
  function contentOf(t) {
    var C = window.TEACHER_CONTENT || {};
    return (t && ((t.gram ? C.grammar : C.topics) || {})[t.id]) || {};
  }
  function lessonResume(t) {
    var L = window.LiveTeacherClient;
    return t && !t.custom && !t.special && L && L.lessonResume ? L.lessonResume(t.id) : null;
  }
  function lessonPayload(t) {
    var p = payload(t);
    if (!p) return null;
    var c = contentOf(t), r = lessonResume(t);
    p.material = {
      phrases: p.phrases.concat((t.gram ? c.x : c.p) || []), dialogue: c.d || [], questions: c.q || [], situations: c.s || [],
      drills: (c.e || []).map(function (x) { return x[0] + ' -> ' + x[1]; })
    };
    if (r) p.resume_step = r.step;
    return p;
  }
  function moreHtml(t) {
    var c = contentOf(t), say = function (x, cls) {
      return '<button class="tr-phrase' + (cls || '') + '" data-sayen="' + esc(x) + '"><span><b>' + esc(x) + '</b></span><i>🔊</i></button>';
    };
    return ((t.gram ? c.x : c.p) || []).map(function (x) { return say(x); }).join('')
      + ((c.d || []).length ? '<div class="tr-d-sec">' + Lx('rm.dialogue') + ' <small>· ' + Lx('rm.tap_hear') + '</small></div>'
        + c.d.map(function (x, i) { return say(x, i % 2 ? ' me' : ''); }).join('') : '');
  }
  function bindMore() {
    $('trDetailIn').querySelectorAll('[data-sayen]').forEach(function (b) { b.onclick = function () { speak(b.dataset.sayen); b.classList.add('said'); setTimeout(function () { b.classList.remove('said'); }, 900); }; });
  }
  function resumeHtml(t) {
    var r = lessonResume(t);
    return r ? '<div class="tr-d-resume">' + esc(Lx('rm.resume_at', { n: r.step, total: r.total })) + '</div>' : '';
  }
  function topicLabel(t) {
    if (!t) return Lx('rm.by_lesson');
    return (t.i || '💬') + ' ' + t.vi;
  }
  function liveActive() { try { return typeof teacherLiveActive === 'function' && teacherLiveActive(); } catch (e) { return false; } }
  function liveClient() { try { return teacherLive; } catch (e) { return null; } }

  function prepareCall(t) {
    current = t || null;
    turns = []; partialYou = ''; partialTeacher = ''; wasLive = false; speakingNow = false;
    $('trCallTopic').textContent = topicLabel(current);
    $('trTimer').textContent = '00:00';
    var fb = $('teacherFeedback'); if (fb) fb.innerHTML = '';
    var ph = current && !current.special && (current.p || []).concat(((current.gram ? contentOf(current).x : contentOf(current).p) || []).map(function (x) { return [x, '']; }));
    $('trCallPhrasesWrap').classList.toggle('hide', !(ph && ph.length));
    $('trCallPhrases').innerHTML = (ph || []).map(function (p, i) { return '<button data-say="' + i + '" title="' + esc(p[1]) + '">' + esc(p[0]) + '</button>'; }).join('');
    $('trCallPhrases').querySelectorAll('[data-say]').forEach(function (b) { b.onclick = function () { speak(ph[+b.dataset.say][0]); }; });
    setCallState('connecting');
    setStatus(Lx('rm.preparing_t', { t: TEACHER }));
    renderTranscript();
  }
  var unlocking = false;
  function unlockSession() {
    var S = window.AppWebView && window.AppWebView.session;
    return S && S.ensure ? S.ensure('teacher') : Promise.resolve(true);
  }
  async function startCall(t) {
    if (liveActive()) { show('call'); return; }
    if (unlocking) return;
    unlocking = true;
    var ok = false;
    try { ok = await unlockSession(); } finally { unlocking = false; }
    if (!ok || liveActive()) return;
    closeAllSheets();
    if (view !== 'call') returnView = view;
    pendingTopic = t && !t.special ? t : null;
    pendingFocus = t && t.id === '__review' ? 'review' : '';
    if (pendingTopic && byId[pendingTopic.id]) pushRecent(pendingTopic.id);
    else if (pendingTopic && grById[pendingTopic.id]) grPushRecent(pendingTopic.id);
    prepareCall(t);
    show('call');
    try { await teacherToggleLive(); } catch (e) {}
    if (!liveActive() && callState !== 'ended') setCallState('ended');
  }
  function setStatus(text) { if ($('trCallStatus')) $('trCallStatus').textContent = text || ''; }
  function fmt(sec) { var m = Math.floor(sec / 60), s = sec % 60; return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
  function setCallState(state) {
    callState = state;
    var live = state === 'live', ended = state === 'ended';
    var halo = $('trHalo');
    halo.classList.toggle('connecting', state === 'connecting' || state === 'reconnecting');
    halo.classList.toggle('ended', ended);
    if (ended) halo.classList.remove('speaking');
    $('trControls').classList.toggle('hide', ended);
    $('trEnded').classList.toggle('hide', !ended);
    $('trCallBack').classList.toggle('hide', !ended);
    $('trMic').classList.toggle('hide', !live);
    $('trCtlMute').disabled = !live;
    var endLbl = $('trCtlEnd').querySelector('.tr-lbl');
    if (endLbl) endLbl.textContent = state === 'ending' ? Lx('rm.exit_now') : (state === 'connecting' ? Lx('rm.cancel') : Lx('rm.end'));
    if (live && !timerId) {
      wasLive = true;
      timerStart = Date.now();
      timerId = setInterval(function () { $('trTimer').textContent = fmt(Math.floor((Date.now() - timerStart) / 1000)); }, 1000);
    }
    if (ended) {
      if (timerId) { clearInterval(timerId); timerId = 0; }
      partialYou = ''; partialTeacher = ''; renderTranscript();
      $('trAgain').classList.toggle('hide', !current);
      $('trBackHome').textContent = returnView === 'lesson' ? Lx('rm.back_lesson') : Lx('rm.room');
    }
  }
  function onButtons(state) {
    renderLevels();
    if (['connecting', 'live', 'reconnecting', 'ending'].indexOf(state) >= 0) {
      if (view !== 'call') {
        returnView = view;
        if (callState === 'idle' || callState === 'ended') prepareCall(null);
        show('call');
      }
      setCallState(state);
    } else if (state === 'ended') {
      if (callState !== 'idle' && callState !== 'ended') {
        if (wasLive) LS.set(K_CALLS, LS.get(K_CALLS, 0) + 1);
        setCallState('ended');
        setStatus(wasLive ? Lx('rm.ended', { time: $('trTimer').textContent }) : Lx('rm.not_connected'));
      }
      pendingTopic = null; pendingFocus = '';
    }
  }
  function onStatus(state, text) {
    if (state === 'ended' || state === 'idle') return;
    if (state === 'live') { setStatus(speakingNow ? Lx('rm.speaking_now', { t: TEACHER }) : Lx('rm.connected')); return; }
    if (text) setStatus(String(text).replace(/^[🟡🟠🟢🟣⚪]\s*/u, ''));
  }
  function onReady(l) { if (l && l.first_name) { LS.set(K_NAME, String(l.first_name).slice(0, 30)); } }
  function onSpeaking(on) {
    speakingNow = !!on;
    $('trHalo').classList.toggle('speaking', speakingNow);
    if (callState === 'live') setStatus(speakingNow ? Lx('rm.speaking_now', { t: TEACHER }) : Lx('rm.your_turn'));
  }
  function onLevel(v) {
    var x = Math.max(0, Math.min(1, Number(v) || 0));
    var bar = $('trMic') && $('trMic').firstChild; if (bar) bar.style.transform = 'scaleX(' + x.toFixed(2) + ')';
    var now = Date.now();
    if (x > 0.12 && !speakingNow && callState === 'live' && now - lastLevelAt > 600) { lastLevelAt = now; setStatus(Lx('rm.listening')); }
  }
  function onPaused(p) {
    var b = $('trCtlMute');
    b.classList.toggle('on', !!p);
    b.querySelector('i').textContent = p ? '🔇' : '🎙️';
    b.querySelector('.tr-lbl').textContent = p ? Lx('rm.mic_on') : Lx('rm.mic_off');
    if (callState === 'live') setStatus(p ? Lx('rm.mic_is_off') : Lx('rm.your_turn'));
  }
  function clean(s) { s = String(s || '').trim(); return (s === '—' || s === Lx('tc.live_not_started')) ? '' : s; }
  function onSubtitle(you, teacher) {
    partialYou = clean(you); partialTeacher = clean(teacher);
    var last = turns[turns.length - 1];
    if (last && partialYou === last.u) partialYou = '';
    if (last && partialTeacher === last.t) partialTeacher = '';
    renderTranscript();
  }
  function onTurn(user, teacher) {
    user = clean(user); teacher = clean(teacher);
    if (!user && !teacher) return;
    turns.push({ u: user, t: teacher }); turns = turns.slice(-80);
    partialYou = ''; partialTeacher = '';
    renderTranscript();
  }
  function onLesson(x) {
    if (x && $('trCallTopic')) $('trCallTopic').textContent = topicLabel(current) + ' · ' + x.step + '/' + x.total;
  }
  function onEnded() {  }
  function msg(cls, who, text) { return '<div class="tr-msg ' + cls + '"><small>' + who + '</small>' + esc(text) + '</div>'; }
  function renderTranscript() {
    var box = $('trTranscript'); if (!box) return;
    var h = '';
    turns.forEach(function (x) {
      if (x.u) h += msg('u', Lx('rm.you'), x.u);
      if (x.t) h += msg('t', TEACHER, x.t);
    });
    if (partialYou) h += msg('u partial', Lx('rm.you'), partialYou);
    if (partialTeacher) h += msg('t partial', TEACHER, partialTeacher);
    if (!h) {
      h = '<div class="tr-empty-tip">' + (callState === 'ended' ? Lx('rm.no_transcript')
        : current && current.t === 'role' ? esc(Lx('rm.role_intro', { t: TEACHER }))
          : Lx('rm.headphones')) + '</div>';
    }
    var stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.innerHTML = h;
    if (stick || partialYou || partialTeacher) box.scrollTop = box.scrollHeight;
  }

  function bind() {
    if (PERSONA.id !== 'lily') document.querySelectorAll('img[src*="lily_"],source[srcset*="lily_"]').forEach(function (el) {
      if (el.getAttribute('src')) el.setAttribute('src', el.getAttribute('src').replace(/lily_/g, PERSONA.id + '_'));
      if (el.getAttribute('srcset')) el.setAttribute('srcset', el.getAttribute('srcset').replace(/lily_/g, PERSONA.id + '_'));
    });
    paintAvatars();
    $('trOpenTopics').onclick = openPicker;
    if ($('trOpenGrammar')) $('trOpenGrammar').onclick = function () { openGrammar(); };
    $('trSeeAll').onclick = openPicker;
    $('trSuggest').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.more) openPicker(); else openDetail(b.dataset.id);
    });
    $('trResume').onclick = resumeLesson;
    var lvSheet = $('trLevelSheet');
    if (lvSheet) {
      document.body.appendChild(lvSheet);
      lvSheet.addEventListener('click', function (e) { if (e.target === lvSheet || e.target.closest('[data-close]')) closeSheet('trLevelSheet'); });
    }
    $('trOpenLevel').onclick = function () { if (lvSheet) openSheet('trLevelSheet'); };
    if (!$('trPicker')) document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && lvSheet && !lvSheet.hidden) closeSheet('trLevelSheet'); });
    ['teacherStart', 'teacherReview', 'teacherReset', 'teacherUpgrade'].forEach(function (id) { var b = $(id); if (b) b.addEventListener('click', function () { closeSheet('trLevelSheet'); show('lesson'); }); });
    document.querySelectorAll('[data-teacher-level]').forEach(function (b) { b.addEventListener('click', function () { closeSheet('trLevelSheet'); show('lesson'); }); });
    $('teacherLesson').addEventListener('click', lessonSay);
    $('teacherLesson').addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#trIntroGo') && $('teacherStart')) $('teacherStart').click(); });
    $('teacherChoices').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('picked', x === b); });
    });
    document.querySelectorAll('[data-tr-home]').forEach(function (b) { b.onclick = function () { show('home'); }; });
    $('trCtlEnd').onclick = function () { $('teacherChatLive').click(); };
    $('trCtlMute').onclick = function () { var c = liveClient(); if (!c || c.state !== 'live') return; if (c.paused) c.resumeMic(); else c.pause(); };
    $('trAgain').onclick = function () { if (current) startCall(current); };
    $('trOther').onclick = function () { callState = 'idle'; show(returnView === 'lesson' ? 'lesson' : 'home'); if (current && current.gram) openGrammar(current.lv); else openPicker(); };
    $('trBackHome').onclick = function () { callState = 'idle'; show(returnView === 'lesson' ? 'lesson' : 'home'); };
    $('trCallBack').onclick = function () { callState = 'idle'; show(returnView === 'lesson' ? 'lesson' : 'home'); };
    renderHome();
    try { var q = new URLSearchParams(location.search).get('topic'); if (q && byId[q]) openDetail(q); } catch (e) {}
    try {
      var gq = new URLSearchParams(location.search).get('grammar');
      if (gq && grById[gq]) openGrammarDetail(gq); else if (gq && grLevel[String(gq).toUpperCase()]) openGrammar(String(gq).toUpperCase());
    } catch (e) {}
  }

  window.TeacherRoom = {
    liveTopic: function () { return lessonPayload(pendingTopic); },
    lessonId: function () { return pendingTopic && !pendingTopic.custom ? pendingTopic.id : ''; },
    liveFocus: function () { return pendingFocus; },
    onButtons: onButtons, onStatus: onStatus, onReady: onReady, onSpeaking: onSpeaking, onLevel: onLevel, onPaused: onPaused,
    onSubtitle: onSubtitle, onTurn: onTurn, onLesson: onLesson, onEnded: onEnded, onContext: onContext, onLessonStep: onLessonStep,
    onLessonData: onLessonData, onLessonError: onLessonError,
    back: back, renderLevels: renderLevels, open: openPicker, openTopic: openDetail, openGrammar: openGrammar, openGrammarTopic: openGrammarDetail, show: show, avatarSvg: avatarSvg
  };
  bind();
})();
