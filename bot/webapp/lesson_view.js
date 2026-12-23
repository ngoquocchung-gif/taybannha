(function (root) {
  'use strict';
  var doc = root.document;
  var state = { key: '', lesson: null, opts: {}, steps: [], done: {}, cur: 0, lock: -1, lockUntil: 0, ro: null, segIds: {}, script: null, zoomBack: null, swipedAt: 0,
    audio: { mode: 'pending', url: '', timeline: null, map: {}, durationMs: 0, fallbackSpeak: false, seg: null, token: 0, nowId: '', selfSeek: false, internalPause: false } };

  function s(v) { return v == null ? '' : String(v).replace(/\s+/g, ' ').trim(); }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function txt(v) { if (v && typeof v === 'object') return s(v.question || v.prompt || v.text || v.option || v.title || ''); return s(v); }
  function ls(fn, fb) { try { return fn(); } catch (e) { return fb; } }
  function $(id) { return doc.getElementById(id); }
  function Lx(k, v) { return root.AppI18n.t(k, v); }

  function speak(text, lang, gender) {
    text = s(text); if (!text) return;
    try {
      var synth = root.speechSynthesis; if (!synth) return;
      synth.cancel();
      var u = new root.SpeechSynthesisUtterance(text); u.lang = lang || 'es-MX'; u.rate = 0.92; u.gender = gender || '';
      var vs = (synth.getVoices && synth.getVoices()) || [];
      var v = vs.filter(function (x) { return x && String(x.lang || '').toLowerCase().indexOf((lang || 'es-MX').slice(0, 2).toLowerCase()) === 0; })[0];
      if (v) u.voice = v;
      synth.speak(u);
    } catch (e) {}
  }
  function sayBtn(text, lang) { return s(text) ? '<button type="button" class="lv-say" data-say="' + esc(text) + '"' + (lang ? ' data-lang="' + esc(lang) + '"' : '') + ' aria-label="' + esc(Lx('lv.listen')) + '">🔊</button>' : ''; }

  function loadDone() { state.done = ls(function () { return JSON.parse(localStorage.getItem('vz_lv_done_' + state.key) || '{}') || {}; }, {}); }
  function saveDone() { ls(function () { localStorage.setItem('vz_lv_done_' + state.key, JSON.stringify(state.done)); }); }
  function updateProgress() {
    var n = state.steps.length, d = state.steps.filter(function (st) { return state.done[st.id]; }).length;
    var pct = n ? Math.round(d * 100 / n) : 0;
    if (state.key) ls(function () { localStorage.setItem('vz_lv_prog_' + state.key, JSON.stringify({ d: d, n: n, t: Date.now() })); });
    var pg = doc.querySelector('.lv-pg'); if (pg) pg.setAttribute('data-progress', d + '/' + n + '/' + pct);
    state.steps.forEach(function (st, i) {
      var sec = $('lv-s-' + st.id), chip = doc.querySelector('.lv-nav [data-go="' + st.id + '"]');
      if (sec) sec.classList.toggle('done', !!state.done[st.id]);
      if (chip) chip.classList.toggle('done', !!state.done[st.id]);
      var b = sec && sec.querySelector('.lv-done');
      if (b) b.textContent = state.done[st.id] ? Lx('lv.undo') : (i === n - 1 ? Lx('lv.finish') : Lx('lv.done_btn') + ' · ' + Lx('lv.next_part'));
    });
    syncPager();
  }
  function pager() { return $('lvPager'); }
  function slideOf(i) { var st = state.steps[i]; return st ? $('lv-s-' + st.id) : null; }
  function slideLeft(i) { var a = slideOf(i), z = slideOf(0); return a && z ? a.offsetLeft - z.offsetLeft : 0; }
  function indexFromScroll() {
    var p = pager(), w = p ? p.clientWidth : 0;
    if (!w) return state.cur;
    return Math.max(0, Math.min(state.steps.length - 1, Math.round(Math.abs(p.scrollLeft) / w)));
  }
  function savePos() { var st = state.steps[state.cur]; if (state.key && st) ls(function () { localStorage.setItem('vz_lv_pos_' + state.key, 'id:' + st.id); }); }
  function loadPos() {
    var v = ls(function () { return localStorage.getItem('vz_lv_pos_' + state.key) || ''; }, '');
    if (v.indexOf('id:') === 0) return indexOfId(v.slice(3));
    var n = parseInt(v, 10);
    return isFinite(n) && n >= 0 ? Math.min(Math.max(0, n - 1), state.steps.length - 1) : -1;
  }
  function goTo(i, smooth) {
    var p = pager(); if (!p || !state.steps.length) return;
    i = Math.max(0, Math.min(state.steps.length - 1, i));
    var left = slideLeft(i);
    if (smooth && !reducedMotion()) { state.lock = i; state.lockUntil = Date.now() + 900; try { p.scrollTo({ left: left, behavior: 'smooth' }); } catch (e) { p.scrollLeft = left; } }
    else { state.lock = -1; p.style.scrollBehavior = 'auto'; p.scrollLeft = left; p.style.scrollBehavior = ''; }
    setCurrent(i);
  }
  function reducedMotion() { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function setCurrent(i) {
    var changed = state.cur !== i;
    state.cur = i;
    syncPager();
    if (changed) { savePos(); markNav(state.steps[i] && state.steps[i].id); if (typeof state.opts.onPage === 'function') state.opts.onPage(state.steps[i].id); }
  }
  function syncPager() {
    var n = state.steps.length, i = state.cur, st = state.steps[i];
    if (!st) return;
    state.steps.forEach(function (x, k) {
      var sec = $('lv-s-' + x.id);
      if (sec) { sec.classList.toggle('on', k === i); sec.setAttribute('aria-hidden', k === i ? 'false' : 'true'); if ('inert' in sec) sec.inert = k !== i; }
    });
    var pos = $('lvPos'); if (pos) pos.textContent = (i + 1) + '/' + n;
    var name = $('lvPosName'); if (name) name.textContent = st.short;
    var prev = $('lvPrev'); if (prev) prev.disabled = i <= 0;
    var next = $('lvNext');
    if (next) {
      var last = i >= n - 1;
      if (state.opts.compact) { next.textContent = '›'; next.setAttribute('aria-label', Lx('vz.l.next')); }
      else next.textContent = last ? Lx('lv.pg_finish') : Lx('lv.pg_next');
      next.classList.toggle('lv-finish', last);
    }
    var rootEl = doc.querySelector('.lv-pg'); if (rootEl) rootEl.setAttribute('data-sec', st.id);
    var art = $('lvMediaArt'); if (art) art.textContent = st.icon;
  }
  function markNav(id) {
    doc.querySelectorAll('.lv-nav [data-go]').forEach(function (c) {
      var on = c.dataset.go === id; c.classList.toggle('on', on); c.setAttribute('aria-selected', on ? 'true' : 'false'); c.tabIndex = on ? 0 : -1;
      if (on) { try { c.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' }); } catch (e) {} }
    });
  }
  function indexOfId(id) { return state.steps.findIndex(function (x) { return x.id === id; }); }
  function finishLesson() {
    var st = state.steps[state.cur];
    if (st && !state.done[st.id]) markDone(st.id, false);
    var left = state.steps.findIndex(function (x) { return !state.done[x.id]; });
    if (left >= 0) { toastMsg(Lx('lv.prog_left', { n: state.steps.filter(function (x) { return !state.done[x.id]; }).length })); goTo(left, true); }
    else toastMsg(Lx('lv.prog_done'));
  }
  function markDone(id, advance) {
    var idx = indexOfId(id);
    if (state.done[id]) { delete state.done[id]; saveDone(); updateProgress(); return; }
    state.done[id] = Date.now(); saveDone(); updateProgress();
    if (typeof state.opts.onProgress === 'function') try { state.opts.onProgress(state.done, state.steps.length); } catch (x) {}
    if (!advance) return;
    if (idx < state.steps.length - 1) goTo(idx + 1, true);
    else finishLesson();
  }
  var fitBound = false, fullH = { w: 0, h: 0 };
  function editing() { var a = doc.activeElement; return !!(a && a.closest && a.closest('.lv-pg') && (/^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) || a.isContentEditable)); }
  function fit() {
    var el = doc.querySelector('.lv-pg'); if (!el || !el.isConnected) return;
    var vh = root.innerHeight || 0, vw = root.innerWidth || 0; if (!vh) return;
    if (vw !== fullH.w || vh > fullH.h) fullH = { w: vw, h: vh };
    el.classList.toggle('lv-typing', editing() && vh < fullH.h - 120);
    var top = el.getBoundingClientRect().top + (root.scrollY || root.pageYOffset || 0);
    var h = top < vh * 0.45 ? vh - top - Math.min(8, top) : vh - 16;
    el.style.setProperty('--lv-h', Math.max(320, Math.round(h)) + 'px');
    if (state.steps.length) { var p = pager(); if (p) { p.style.scrollBehavior = 'auto'; p.scrollLeft = slideLeft(state.cur); p.style.scrollBehavior = ''; } }
  }
  function bindPager(c) {
    var p = pager(); if (!p) return;
    var raf = 0;
    p.addEventListener('scroll', function (e) {
      if (e.target === p) {
        if (raf) return;
        raf = (root.requestAnimationFrame || setTimeout)(function () {
          raf = 0; var i = indexFromScroll();
          if (state.lock >= 0) { if (i !== state.lock && Date.now() < state.lockUntil) return; state.lock = -1; }
          if (i !== state.cur) setCurrent(i);
        });
        return;
      }
    }, { passive: true, capture: true });
    p.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) || '';
      if (/^(INPUT|TEXTAREA|SELECT|AUDIO|VIDEO)$/.test(tag) || (e.target && e.target.isContentEditable)) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      var rtl = (root.getComputedStyle ? root.getComputedStyle(p).direction : '') === 'rtl';
      var fwd = (e.key === 'ArrowRight') !== rtl;
      e.preventDefault(); goTo(state.cur + (fwd ? 1 : -1), true);
    });
    if (!state.opts.compact) bindStage(p);
    if (state.ro) { state.ro.disconnect(); state.ro = null; }
    if (root.ResizeObserver) { var w0 = -1; state.ro = new root.ResizeObserver(function () { var w = p.clientWidth; if (w !== w0) { w0 = w; fit(); } }); state.ro.observe(p); }
    if (!fitBound) {
      fitBound = true; root.addEventListener('resize', fit);
      doc.addEventListener('focusin', function () { setTimeout(fit, 350); });
      doc.addEventListener('focusout', function () { setTimeout(fit, 120); });
    }
  }

  function stepBy(d, p) {
    var rtl = (root.getComputedStyle ? root.getComputedStyle(p).direction : '') === 'rtl';
    goTo(state.cur + (rtl ? -d : d), true);
  }
  function bindStage(p) {
    var media = $('lvMedia'); if (!media) return;
    var sx = 0, sy = 0, sid = null, wheelUntil = 0;
    media.addEventListener('pointerdown', function (e) { sid = e.pointerId; sx = e.clientX; sy = e.clientY; });
    media.addEventListener('pointercancel', function () { sid = null; });
    media.addEventListener('dragstart', function (e) { e.preventDefault(); });
    media.addEventListener('pointerup', function (e) {
      if (e.pointerId !== sid) return; sid = null;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      state.swipedAt = Date.now(); stepBy(dx < 0 ? 1 : -1, p);
    });
    media.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaX) < 20 || Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (Date.now() < wheelUntil) return;
      wheelUntil = Date.now() + 700; stepBy(e.deltaX > 0 ? 1 : -1, p);
    }, { passive: false });
  }

  function block(title, inner, cls) { return inner ? '<div class="lv-block' + (cls ? ' ' + cls : '') + '">' + (title ? '<div class="lv-label">' + title + '</div>' : '') + inner + '</div>' : ''; }
  function list(items, fn) { items = arr(items).filter(function (x) { return txt(x); }); return items.length ? '<ul class="lv-list">' + items.map(function (x, i) { return '<li>' + (fn ? fn(x, i) : esc(txt(x))) + '</li>'; }).join('') + '</ul>' : ''; }
  function reveal(label, inner) { return inner ? '<details class="lv-reveal"><summary>' + label + '</summary><div class="lv-reveal-body">' + inner + '</div></details>' : ''; }
  var SIT_GROUP = { edu: 'education', tra: 'travel', foo: 'food', hea: 'health', fin: 'finance', cul: 'culture', bus: 'business', dai: 'daily', nat: 'nature', dig: 'digital' };
  function situationKey(L) {
    var m = /^([a-z]{3})_\d{2}_.+_s(\d{2})$/.exec(s(L.situation_id));
    return m && SIT_GROUP[m[1]] ? 'bot.situations.' + SIT_GROUP[m[1]] + '.' + m[2] : '';
  }
  function situationText(L) {
    var I = root.AppI18n, k = situationKey(L);
    if (k && I && typeof I.has === 'function' && I.has(k)) return s(I.t(k));
    var label = s(L.situation_label), ui = I && typeof I.ui === 'function' ? I.ui() : '';
    if (label && ui && ui === (s(L.support_lang) || 'vi')) return label;
    return s(L.situation);
  }
  function supportLang() { return s(state.lesson && state.lesson.support_lang) || 'vi'; }
  function narrationHint() {
    var code = supportLang(), I = root.AppI18n, info = I && I.info ? I.info(code) : null;
    return code === 'vi' ? Lx('lv.narr_vi') : (info && info.native) || code;
  }
  function audioSlot(kind, title, hint) {
    return '<div class="lv-audio" id="lvAudioBox-' + kind + '"><div class="lv-audio-head"><span class="lv-audio-ico">' + (kind !== 'vi' ? '🇪🇸' : supportLang() === 'vi' ? '🇻🇳' : '🗣️') + '</span><div><b>' + title + '</b><small>' + hint + '</small></div></div>'
      + '<audio id="lvAudio-' + kind + '" controls preload="none" hidden></audio><div class="lv-audio-status" id="lvAudioStatus-' + kind + '">' + esc(Lx('lv.preparing')) + '</div>'
      + '<button type="button" class="lv-btn lv-btn-soft" id="lvRetryAudio-' + kind + '" hidden>' + esc(Lx('lv.redo_audio')) + '</button></div>';
  }

  function segBtn(id) { return state.segIds[id] ? '<button type="button" class="lv-seg" data-audio-segment-id="' + esc(id) + '" aria-label="' + esc(Lx('lv.listen_seg')) + '">🔊</button>' : ''; }
  function lessonPlayer() {
    return '<div class="lv-player" id="lvPlayer"><div class="lv-audio-head"><span class="lv-audio-ico">🎧</span><div><b>' + esc(Lx('lv.player_title')) + '</b><small>' + esc(Lx('lv.player_hint')) + '</small></div></div>'
      + '<audio id="lvAudioLesson" controls preload="metadata" hidden></audio>'
      + '<div class="lv-player-actions"><button type="button" class="lv-btn lv-btn-soft" id="lvPlayAll" hidden>' + esc(Lx('lv.play_all')) + '</button>'
      + '<button type="button" class="lv-btn lv-btn-soft" id="lvRetrySync" hidden>' + esc(Lx('lv.resync')) + '</button>'
      + '<button type="button" class="lv-btn lv-btn-soft" id="lvRetryLessonAudio" hidden>' + esc(Lx('lv.redo_audio')) + '</button></div>'
      + '<div class="lv-audio-status" id="lvAudioLessonStatus">' + esc(Lx('lv.preparing')) + '</div></div>';
  }

  function dialogueScenes(L) {
    var Core = root.VipLessonCore;
    if (Core && Core.lessonDialogueScenes) return Core.lessonDialogueScenes(L);
    var sits = arr(L.situations).filter(function (x) { return x && typeof x === 'object'; }), out = [];
    sits.forEach(function (st, i) { out.push({ situation_index: i, title: s(st.title), context_vi: s(st.context_vi), context_en: s(st.context_en), source: 'situations', turns: arr(st.dialogue).map(function (t, j) { return t && s(t.text) ? { speaker: s(t.speaker), text: s(t.text), line_index: j } : null; }).filter(Boolean) }); });
    if (!out.length && arr(L.dialogue).length) out = [{ situation_index: 0, title: '', source: 'dialogue', turns: arr(L.dialogue).map(function (t, j) { return t && s(t.text) ? { speaker: s(t.speaker), text: s(t.text), line_index: j } : null; }).filter(Boolean) }];
    return out;
  }
  function lineId(sc, t) { return sc.source === 'dialogue' ? 'dlg-root-l' + (t.line_index + 1) : 'dlg-s' + (sc.situation_index + 1) + '-l' + (t.line_index + 1); }
  function secDialogue(L) {
    var sits = dialogueScenes(L);
    var speakers = [];
    var h = lessonPlayer() + '<div class="lv-legacy" hidden>' + audioSlot('en', Lx('lv.dialog_audio'), Lx('lv.dialog_audio_hint')) + audioSlot('vi', Lx('lv.guide_audio'), narrationHint()) + '</div>';
    h += '<div class="lv-tools"><label class="lv-switch"><input type="checkbox" id="lvHideLines"><span></span>' + esc(Lx('lv.hide_lines')) + '</label><small>' + esc(Lx('lv.tap_line')) + '</small></div>';
    sits.forEach(function (sc, i) {
      var ctxId = 'ctx-s' + (sc.situation_index + 1);
      var ctxVi = sc.context_vi ? '<p class="lv-scene-ctx lv-segline">' + esc(sc.context_vi) + segBtn(ctxId) + '</p>' : '';
      var ctxEn = sc.context_en ? '<p class="lv-scene-ctx en lv-segline" lang="es">' + esc(sc.context_en) + (sc.context_vi ? '' : segBtn(ctxId)) + '</p>' : '';
      h += '<div class="lv-scene">' + (s(sc.title) || sits.length > 1 ? '<div class="lv-scene-title"><span>' + esc(Lx('lv.scene', { n: i + 1 })) + '</span>' + esc(sc.title) + '</div>' : '')
        + ctxVi + ctxEn
        + '<div class="lv-chat">' + sc.turns.map(function (t) {
          var sp = s(t.speaker); if (sp && speakers.indexOf(sp) < 0) speakers.push(sp);
          var side = speakers.indexOf(sp) % 2 ? 'r' : 'l';
          var cue = s(t.cue);
          var Core = root.VipLessonCore, known = state.segIds[lineId(sc, t)];
          var gender = (known && known.gender) || (Core && Core.guessGender && Core.guessGender(sp)) || (speakers.indexOf(sp) % 2 ? 'male' : 'female');
          return '<button type="button" class="lv-bubble ' + side + '" data-gender="' + gender + '" data-audio-segment-id="' + esc(lineId(sc, t)) + '" data-text="' + esc(t.text) + '"><small>' + esc(sp || '…') + (cue ? ' <i class="lv-cue" lang="es">' + esc(cue) + '</i>' : '') + '</small><span lang="es">' + esc(t.text) + '</span></button>';
        }).join('') + '</div></div>';
    });
    return h;
  }

  function secVocab(L) {
    var v = arr(L.vocabulary).filter(function (x) { return x && s(x.word); });
    if (!v.length) return '';
    return '<div class="lv-tools"><label class="lv-switch"><input type="checkbox" id="lvHideMeaning"><span></span>' + esc(Lx('lv.hide_meaning')) + '</label><small>' + esc(Lx('lv.n_words', { n: v.length })) + '</small></div>'
      + '<div class="lv-cards">' + v.map(function (w) {
        return '<div class="lv-word"><div class="lv-word-top"><div><b lang="es">' + esc(w.word) + '</b>' + (s(w.pronunciation) ? '<i>' + esc(w.pronunciation) + '</i>' : '') + '</div>' + sayBtn(w.word) + '</div>'
          + '<div class="lv-mean" tabindex="0">' + (s(w.meaning_vi) ? '<p>' + esc(w.meaning_vi) + '</p>' : '') + (s(w.meaning_en) ? '<p class="en" lang="es">' + esc(w.meaning_en) + '</p>' : '') + '</div>'
          + (s(w.example) ? '<div class="lv-ex"><span lang="es">' + esc(w.example) + '</span>' + sayBtn(w.example) + '</div>' : '')
          + (s(w.common_mistake) ? '<div class="lv-warn">⚠️ ' + esc(w.common_mistake) + '</div>' : '') + '</div>';
      }).join('') + '</div>';
  }

  function secGrammar(L) {
    var gp = L.grammar_point;
    if (!gp) return '';
    if (typeof gp !== 'object') return '<p>' + esc(gp) + '</p>';
    var h = (s(gp.title) ? '<div class="lv-gtitle">' + esc(gp.title) + '</div>' : '')
      + (s(gp.structure) ? '<div class="lv-formula" lang="es">' + esc(gp.structure) + '</div>' : '')
      + (s(gp.explanation_vi) ? '<p>' + esc(gp.explanation_vi) + '</p>' : '')
      + (s(gp.explanation_en) ? '<p class="lv-muted" lang="es">' + esc(gp.explanation_en) + '</p>' : '');
    var ex = arr(gp.examples).filter(function (x) { return txt(x); });
    if (ex.length) h += block(Lx('lv.examples'), '<div class="lv-lines">' + ex.map(function (x) { return '<div class="lv-line"><span lang="es">' + esc(txt(x)) + '</span>' + sayBtn(txt(x)) + '</div>'; }).join('') + '</div>');
    if (s(gp.common_mistake)) h += '<div class="lv-warn">⚠️ ' + esc(gp.common_mistake) + '</div>';
    return h;
  }

  function secPron(L) {
    var pr = obj(L.pronunciation);
    if (!s(pr.target) && !s(pr.mouth_tip) && !arr(pr.drill_sentences).length) return '';
    var pairs = arr(pr.minimal_pairs).map(txt).filter(Boolean), drills = arr(pr.drill_sentences).map(txt).filter(Boolean);
    return (s(pr.target) ? '<div class="lv-gtitle">🎯 ' + esc(pr.target) + '</div>' : '')
      + (s(pr.explanation_vi) ? '<p>' + esc(pr.explanation_vi) + '</p>' : '')
      + (s(pr.mouth_tip) ? '<div class="lv-tip">👄 ' + esc(pr.mouth_tip) + '</div>' : '')
      + (pairs.length ? block(Lx('lv.pairs'), '<div class="lv-chips-row">' + pairs.map(function (p) { return '<button type="button" class="lv-chip" data-say="' + esc(p.replace(/\s*[–—\/|-]\s*/g, ', ')) + '">🔊 ' + esc(p) + '</button>'; }).join('') + '</div>') : '')
      + (drills.length ? block(Lx('lv.drills'), '<div class="lv-lines">' + drills.map(function (d, i) { return '<div class="lv-line"><span lang="es">' + (i + 1) + '. ' + esc(d) + '</span>' + sayBtn(d) + '</div>'; }).join('') + '</div>') : '');
  }

  function qa(question, answer, explain, tag) {
    return '<div class="lv-task">' + (tag ? '<span class="lv-tag">' + esc(tag) + '</span>' : '') + '<p>' + esc(question) + '</p>'
      + (s(answer) || s(explain) ? reveal(Lx('lv.show_answer'), (s(answer) ? '<p><b>' + esc(Lx('lv.answer')) + ':</b> ' + esc(answer) + '</p>' : '') + (s(explain) ? '<p class="lv-muted">' + esc(explain) + '</p>' : '')) : '') + '</div>';
  }
  var TYPE_KEY = { vocabulary: 'sec_vocab', grammar: 'sec_grammar', listening: 'type_listening', speaking: 'short_speak', writing: 'short_write', transformation: 'type_transform', sentence_transformation: 'type_transform', comprehension: 'type_comprehension', reading: 'type_reading', translation: 'type_translation', fill_blank: 'type_fill', matching: 'type_matching', pronunciation: 'sec_pron' };
  function typeName(t) { t = s(t); var k = TYPE_KEY[t.toLowerCase().replace(/[\s-]+/g, '_')]; return k ? Lx('lv.' + k) : t; }

  function secPractice(L) {
    var h = '';
    var li = obj(L.listening), lq = arr(li.questions).filter(function (x) { return txt(x); }), keys = arr(li.answer_key);
    if (lq.length) h += block(Lx('lv.listen_answer'), lq.map(function (q, i) { return qa((i + 1) + '. ' + txt(q), txt(keys[i]) || (q && q.answer) || '', q && q.explanation_vi); }).join(''));
    var pr = arr(L.practice).filter(function (x) { return txt(x); });
    if (pr.length) h += block(Lx('lv.exercises'), pr.map(function (x, i) { return qa((i + 1) + '. ' + txt(x), x && x.answer, x && (x.explanation_vi || x.explanation), x && typeName(x.type)); }).join(''));
    var pq = L.practice_question;
    if (pq && typeof pq === 'object' && s(pq.question)) h += block(Lx('lv.extra_q'), qa(pq.question, pq.answer, s(pq.explanation_vi) + (s(pq.explanation_en) ? ' — ' + s(pq.explanation_en) : '')));
    else if (s(pq)) h += block(Lx('lv.extra_q'), '<div class="lv-task"><p>' + esc(pq) + '</p></div>');
    return h;
  }

  function secSpeak(L) {
    var sp = obj(L.speaking), spp = L.speaking_prompt, h = '';
    var instr = s(sp.instruction_vi) || s(obj(spp).instruction_vi);
    if (instr) h += '<p>' + esc(instr) + '</p>';
    var prompts = arr(sp.prompts).map(txt).filter(Boolean);
    if (spp && typeof spp === 'object') [spp.prompt_1, spp.prompt_2].forEach(function (p) { p = s(p); if (p && prompts.indexOf(p) < 0) prompts.push(p); });
    else if (s(spp) && prompts.indexOf(s(spp)) < 0) prompts.push(s(spp));
    if (prompts.length) h += block(Lx('lv.speak_about'), '<div class="lv-lines">' + prompts.map(function (p, i) { return '<div class="lv-line big"><span lang="es"><b>' + (i + 1) + '.</b> ' + esc(p) + '</span>' + sayBtn(p) + '</div>'; }).join('') + '</div>');
    var fu = arr(sp.followups).map(txt).filter(Boolean);
    if (fu.length) h += block(Lx('lv.followups'), list(fu, function (x) { return '<span lang="es">' + esc(x) + '</span>'; }));
    var tw = arr(sp.target_words).map(txt).filter(Boolean);
    if (tw.length) h += block(Lx('lv.try_use'), '<div class="lv-chips-row">' + tw.map(function (w) { return '<span class="lv-chip static" lang="es">' + esc(w) + '</span>'; }).join('') + '</div>');
    if (s(sp.target_grammar)) h += '<div class="lv-tip">' + esc(Lx('lv.use_grammar')) + ': <b>' + esc(sp.target_grammar) + '</b></div>';
    var sc = arr(sp.self_check).map(txt).filter(Boolean);
    if (sc.length) h += block(Lx('lv.self_check'), checklist('speak', sc));
    return h;
  }
  function checklist(name, items) {
    var saved = ls(function () { return JSON.parse(localStorage.getItem('vz_lv_chk_' + state.key + '_' + name) || '{}') || {}; }, {});
    return '<div class="lv-check" data-chk="' + name + '">' + items.map(function (x, i) { return '<label><input type="checkbox" data-i="' + i + '"' + (saved[i] ? ' checked' : '') + '><span>' + esc(x) + '</span></label>'; }).join('') + '</div>';
  }

  function secWrite(L) {
    var w = obj(L.writing);
    if (!s(w.prompt)) return '';
    var draft = ls(function () { return localStorage.getItem('vz_lv_write_' + state.key) || ''; }, '');
    return (s(w.instruction_vi) ? '<p>' + esc(w.instruction_vi) + '</p>' : '')
      + '<div class="lv-prompt" lang="es">' + esc(w.prompt) + '</div>'
      + (arr(w.requirements).length ? block(Lx('lv.requirements'), list(w.requirements)) : '')
      + '<textarea class="lv-textarea" id="lvWrite" rows="5" placeholder="' + esc(Lx('lv.write_ph')) + '">' + esc(draft) + '</textarea>'
      + '<div class="lv-count" id="lvWriteCount"></div>'
      + reveal(Lx('lv.model_answer'), s(w.model_answer) ? '<p lang="es">' + esc(w.model_answer) + '</p>' : '');
  }

  function norm(t) { return s(t).toLowerCase().replace(/^[a-h][\).:\-]\s+/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }
  function correctIndex(q) {
    var opts = arr(q.options).map(txt), ans = s(q.answer || q.correct || q.correct_answer);
    if (!opts.length || !ans) return -1;
    var m = ans.match(/^([A-Ha-h])(?:[\).:\-\s]|$)/);
    if (m && (ans.length === 1 || /^[A-Ha-h][\).:]/.test(ans))) { var k = m[1].toUpperCase().charCodeAt(0) - 65; if (k < opts.length) return k; }
    var n = norm(ans);
    for (var i = 0; i < opts.length; i++) if (norm(opts[i]) === n) return i;
    for (i = 0; i < opts.length; i++) { var o = norm(opts[i]); if (o && n && (o.indexOf(n) >= 0 || n.indexOf(o) >= 0) && Math.min(o.length, n.length) > 2) return i; }
    if (m) { k = m[1].toUpperCase().charCodeAt(0) - 65; if (k < opts.length) return k; }
    return -1;
  }
  function secQuiz(L) {
    var qs = arr(obj(L.quiz).questions).filter(function (q) { return txt(q); });
    if (!qs.length) return '';
    return '<div class="lv-score" id="lvScore">' + esc(Lx('lv.quiz_pick')) + '</div>' + qs.map(function (q, i) {
      var opts = arr(q && q.options).map(txt).filter(Boolean), ci = q && typeof q === 'object' ? correctIndex(q) : -1;
      return '<div class="lv-q" data-q="' + i + '" data-ci="' + ci + '"><p><b>' + (i + 1) + '.</b> ' + esc(txt(q)) + (q && s(q.skill) ? ' <span class="lv-tag">' + esc(typeName(q.skill)) + '</span>' : '') + '</p>'
        + (opts.length ? '<div class="lv-opts">' + opts.map(function (o, j) { return '<button type="button" class="lv-opt" data-j="' + j + '"><span>' + String.fromCharCode(65 + j) + '</span>' + esc(o.replace(/^[A-Ha-h][\).:]\s+/, '')) + '</button>'; }).join('') + '</div>' : '')
        + '<div class="lv-qfb" hidden>' + (s(q && q.answer) ? '<p><b>' + esc(Lx('lv.answer')) + ':</b> ' + esc(q.answer) + '</p>' : '') + (s(q && q.explanation_vi) ? '<p class="lv-muted">' + esc(q.explanation_vi) + '</p>' : '') + '</div>'
        + (!opts.length ? reveal(Lx('lv.show_answer'), (s(q && q.answer) ? '<p><b>' + esc(Lx('lv.answer')) + ':</b> ' + esc(q.answer) + '</p>' : '') + (s(q && q.explanation_vi) ? '<p class="lv-muted">' + esc(q.explanation_vi) + '</p>' : '')) : '')
        + '</div>';
    }).join('');
  }

  function secReview(L) {
    var rv = obj(L.review), as = obj(L.assessment), h = '';
    var qr = arr(rv.quick_review).map(txt).filter(Boolean);
    if (qr.length) h += block(Lx('lv.quick_review'), '<div class="lv-chips-row">' + qr.map(function (x) { return '<span class="lv-chip static">' + esc(x) + '</span>'; }).join('') + '</div>');
    var sc = arr(as.success_criteria).map(txt).filter(Boolean);
    if (sc.length) h += block(Lx('lv.pass_when'), checklist('success', sc));
    var mc = arr(as.mastery_checks).map(txt).filter(Boolean);
    if (mc.length) h += block(Lx('lv.mastery'), list(mc));
    if (s(L.lesson_tip)) h += '<div class="lv-tip big">💡 ' + esc(L.lesson_tip) + '</div>';
    var days = arr(rv.spaced_review_days).map(function (d) { return parseInt(d, 10); }).filter(function (d) { return d > 0; });
    if (days.length) h += '<div class="lv-next">' + esc(Lx('lv.review_after', { days: days.join(' · ') })) + '</div>';
    var nf = arr(rv.next_review_focus).map(txt).filter(Boolean);
    if (nf.length) h += block(Lx('lv.next_focus'), list(nf));
    return h;
  }

  var SECTIONS = [
    { id: 'dialogue', icon: '💬', title: 'lv.sec_dialogue', short: 'lv.short_dialogue', fn: secDialogue },
    { id: 'vocab', icon: '📚', title: 'lv.sec_vocab', short: 'lv.sec_vocab', fn: secVocab },
    { id: 'grammar', icon: '📖', title: 'lv.sec_grammar', short: 'lv.sec_grammar', fn: secGrammar },
    { id: 'pron', icon: '👄', title: 'lv.sec_pron', short: 'lv.sec_pron', fn: secPron },
    { id: 'practice', icon: '🧩', title: 'lv.sec_practice', short: 'lv.sec_practice', fn: secPractice },
    { id: 'speak', icon: '🎤', title: 'lv.sec_speak', short: 'lv.short_speak', fn: secSpeak },
    { id: 'write', icon: '✍️', title: 'lv.sec_write', short: 'lv.short_write', fn: secWrite },
    { id: 'quiz', icon: '🧪', title: 'lv.sec_quiz', short: 'lv.quiz_short', fn: secQuiz },
    { id: 'review', icon: '🏆', title: 'lv.sec_review', short: 'lv.short_review', fn: secReview },
  ];
  function meta(id, L) {
    if (id === 'vocab') return Lx('lv.n_words', { n: arr(L.vocabulary).length });
    if (id === 'dialogue') { var n = arr(L.situations).length; return n > 1 ? Lx('lv.n_scenes', { n: n }) : ''; }
    if (id === 'quiz') return Lx('lv.n_questions', { n: arr(obj(L.quiz).questions).length });
    if (id === 'practice') return Lx('lv.n_exercises', { n: arr(L.practice).length + arr(obj(L.listening).questions).length });
    return '';
  }

  function render(container, lesson, opts) {
    if (!container || !lesson) return;
    opts = opts || {};
    stopAudio(true);
    state.lesson = lesson; state.opts = opts;
    state.script = null; state.segIds = {};
    try { var CoreR = root.VipLessonCore; if (CoreR && CoreR.buildLessonAudioScript) { state.script = CoreR.buildLessonAudioScript(lesson); state.script.segments.forEach(function (x) { state.segIds[x.id] = x; }); } } catch (e) { state.script = null; state.segIds = {}; }
    state.audio = { mode: 'pending', url: '', timeline: null, map: {}, durationMs: 0, fallbackSpeak: false, seg: null, token: 0, nowId: '', selfSeek: false, internalPause: false };
    state.key = String(opts.key || (s(lesson.title) + '|' + s(lesson.level))).slice(0, 120);
    loadDone();
    var L = lesson, built = [];
    if (opts.sections) built = opts.sections.slice();
    else SECTIONS.forEach(function (sec) { var html = ''; try { html = sec.fn(L) || ''; } catch (e) { html = ''; } if (s(html.replace(/<[^>]+>/g, ''))) built.push({ id: sec.id, icon: sec.icon, title: Lx(sec.title), short: Lx(sec.short), html: html }); });
    state.steps = built;
    var pills = [];
    if (s(L.level)) pills.push('<span class="lv-pill strong">' + esc(L.level) + '</span>');
    if (parseInt(L.estimated_time, 10) > 0) pills.push('<span class="lv-pill">' + esc(Lx('lv.minutes', { n: parseInt(L.estimated_time, 10) })) + '</span>');
    if (opts.badge) pills.push('<span class="lv-pill">' + esc(opts.badge) + '</span>');
    var n = built.length;
    var sitText = situationText(L);
    var stage = '<figure class="lv-media" id="lvMedia" aria-label="' + esc(Lx('lv.img_alt')) + '">'
      + '<img class="lv-media-blur" id="lvHeroBlur" alt="" aria-hidden="true" draggable="false" hidden><img id="lvHeroImg" alt="' + esc(Lx('lv.img_alt')) + '" draggable="false" hidden>'
      + '<div class="lv-media-empty" id="lvHeroEmpty"><div class="lv-media-art" id="lvMediaArt">💬</div><div class="lv-media-note" id="lvHeroNote">' + esc(opts.imageNote || Lx('lv.img_loading')) + '</div><button type="button" class="lv-btn lv-btn-soft" id="lvRetryImage" hidden>' + esc(Lx('lv.redo_img')) + '</button></div>'
      + '<div class="lv-ov">' + (opts.back ? '<button type="button" class="lv-back" id="lvBack">‹ ' + esc(String(opts.back).replace(/^[‹<\s]+/, '')) + '</button>' : '')
      + '<span class="lv-ov-sp"></span>' + pills.join('')
      + '<button type="button" class="lv-zoom-btn" id="lvZoom" aria-label="' + esc(Lx('v6.mindmap.phong_to')) + '" hidden>⤢</button></div>'
      + '<figcaption class="lv-status" id="lvStatus" role="status"' + (statusText ? '' : ' hidden') + '>' + esc(statusText) + '</figcaption></figure>';
    closeZoom();
    var h = '<div class="lv lv-pg lv-audio-pending' + (opts.compact ? ' lv-compact' : '') + '">' + (opts.compact ? '' : stage)
      + '<div class="lv-main"><header class="lv-top"><h2 class="lv-title" title="' + esc(L.title || '') + '">' + esc(L.title || '') + '</h2>'
      + (sitText ? '<p class="lv-sit">📍 ' + esc(sitText) + '</p>' : '')
      + '<nav class="lv-nav" role="tablist" aria-label="' + esc(Lx('lv.parts')) + '">' + built.map(function (st, i) { return '<button type="button" role="tab" id="lv-t-' + st.id + '" aria-controls="lv-s-' + st.id + '" aria-selected="false" tabindex="-1" data-go="' + st.id + '"><span class="n">' + (i + 1) + '</span>' + st.icon + ' ' + esc(st.short) + '</button>'; }).join('') + '</nav></header>'
      + '<div class="lv-pager" id="lvPager" tabindex="0" aria-roledescription="carousel" aria-label="' + esc(Lx('lv.parts')) + '">'
      + built.map(function (st, i) {
        var m = meta(st.id, L);
        return '<section class="lv-step lv-slide" id="lv-s-' + st.id + '" role="tabpanel" aria-roledescription="slide" aria-labelledby="lv-t-' + st.id + '" data-i="' + i + '"><div class="lv-slide-in">'
          + '<div class="lv-slide-head"><span class="lv-num">' + (i + 1) + '</span><span class="lv-step-title">' + st.icon + ' ' + esc(st.title) + (m ? '<small>' + esc(m) + '</small>' : '') + '</span></div>'
          + '<div class="lv-step-body">' + st.html + '</div>' + (opts.sections ? '' : '<div class="lv-step-foot"><button type="button" class="lv-btn lv-done" data-done="' + st.id + '"></button></div>') + '</div></section>';
      }).join('')
      + '</div>'
      + '<div class="lv-foot"><button type="button" class="lv-btn lv-btn-soft lv-prev" id="lvPrev"' + (opts.compact ? ' aria-label="' + esc(Lx('vz.l.prev')) + '"' : '') + '>' + (opts.compact ? '‹' : esc(Lx('lv.pg_prev'))) + '</button>'
      + '<div class="lv-pos" aria-live="polite"><b id="lvPos"></b><small id="lvPosName"></small></div>'
      + '<button type="button" class="lv-btn lv-next-btn" id="lvNext"></button></div>'
      + '</div></div>';
    container.innerHTML = h;
    bind(container);
    bindPlayer();
    bindPager(container);
    var saved = loadPos();
    var first = saved >= 0 ? saved : Math.max(0, built.findIndex(function (st) { return !state.done[st.id]; }));
    state.cur = first;
    updateProgress();
    fit();
    goTo(first, false);
    markNav(built[first] && built[first].id);
    if (root.requestAnimationFrame) root.requestAnimationFrame(fit);
    if (opts.image) setImage(opts.image);
  }

  function bind(c) {
    if (!c._lvDelegated) { c._lvDelegated = true; bindDelegated(c); }
    var wr = c.querySelector('#lvWrite');
    if (wr) {
      var count = function () { var n = (wr.value.trim().match(/\S+/g) || []).length; var el = c.querySelector('#lvWriteCount'); if (el) el.textContent = n ? Lx('lv.words_saved', { n: n }) : ''; };
      wr.addEventListener('input', function () { ls(function () { localStorage.setItem('vz_lv_write_' + state.key, wr.value); }); count(); });
      count();
    }
  }
  function bindDelegated(c) {
    c.addEventListener('click', function (e) {
      var t = e.target;
      var segEl = t.closest('[data-audio-segment-id]');
      if (segEl) { e.preventDefault(); onSegmentClick(segEl); return; }
      var from = t.closest('[data-audio-from]');
      if (from) { e.preventDefault(); playSegment(from.dataset.audioFrom, { toEnd: true }); return; }
      if (t.id === 'lvPlayAll') { playAll(); return; }
      if (t.id === 'lvRetrySync') { if (typeof state.opts.onRetrySync === 'function') state.opts.onRetrySync(); return; }
      if (t.id === 'lvRetryLessonAudio' || (t.id && t.id.indexOf('lvRetryAudio-') === 0 && typeof state.opts.onRetryLessonAudio === 'function')) { armRetryTts(t); return; }
      var say = t.closest('[data-say]');
      if (say) { e.preventDefault(); speak(say.dataset.say, say.dataset.lang || 'es-MX'); say.classList.add('playing'); setTimeout(function () { say.classList.remove('playing'); }, 900); if (say.classList.contains('lv-bubble')) say.classList.add('heard'); return; }
      var go = t.closest('[data-go]'); if (go && c.contains(go) && go.closest('.lv-nav')) { goTo(indexOfId(go.dataset.go), true); return; }
      if (t.closest('#lvPrev')) { goTo(state.cur - 1, true); return; }
      if (t.closest('#lvNext')) { if (state.cur >= state.steps.length - 1) { if (typeof state.opts.onFinish === 'function') state.opts.onFinish(); else finishLesson(); } else goTo(state.cur + 1, true); return; }
      var dn = t.closest('[data-done]');
      if (dn) { markDone(dn.dataset.done, true); return; }
      var opt = t.closest('.lv-opt');
      if (opt) {
        var q = opt.closest('.lv-q'); if (q.classList.contains('answered')) return;
        var ci = parseInt(q.dataset.ci, 10), j = parseInt(opt.dataset.j, 10);
        q.classList.add('answered');
        q.querySelectorAll('.lv-opt').forEach(function (b, k) { b.disabled = true; if (k === ci) b.classList.add('right'); });
        if (ci >= 0) { opt.classList.add(j === ci ? 'right' : 'wrong'); q.dataset.ok = j === ci ? '1' : '0'; }
        else { opt.classList.add('picked'); q.dataset.ok = ''; }
        var fb = q.querySelector('.lv-qfb'); if (fb) fb.hidden = false;
        scoreQuiz(c);
        return;
      }
      var mean = t.closest('.lv-hide-meaning .lv-mean'); if (mean) { mean.classList.toggle('show'); return; }
      if (t.closest('#lvZoom')) { if (Date.now() - state.swipedAt > 400) openZoom(); return; }
      if (t.id === 'lvRetryImage' && typeof state.opts.onRetryImage === 'function') { state.opts.onRetryImage(); return; }
      if (t.id && t.id.indexOf('lvRetryAudio-') === 0 && typeof state.opts.onRetryAudio === 'function') { state.opts.onRetryAudio(t.id.slice(13)); return; }
      if (t.closest('#lvBack') && typeof state.opts.onBack === 'function') { state.opts.onBack(); return; }
    });
    c.addEventListener('change', function (e) {
      var t = e.target;
      if (t.id === 'lvHideLines') c.querySelector('#lv-s-dialogue').classList.toggle('lv-hide-lines', t.checked);
      if (t.id === 'lvHideMeaning') { var sec = c.querySelector('#lv-s-vocab'); sec.classList.toggle('lv-hide-meaning', t.checked); sec.querySelectorAll('.lv-mean.show').forEach(function (m) { m.classList.remove('show'); }); }
      var chk = t.closest('[data-chk]');
      if (chk) { var o = {}; chk.querySelectorAll('input').forEach(function (x) { if (x.checked) o[x.dataset.i] = 1; }); ls(function () { localStorage.setItem('vz_lv_chk_' + state.key + '_' + chk.dataset.chk, JSON.stringify(o)); }); }
    });
  }
  function scoreQuiz(c) {
    var qs = c.querySelectorAll('.lv-q'), done = 0, ok = 0, graded = 0;
    qs.forEach(function (q) { if (q.classList.contains('answered')) { done++; if (q.dataset.ok !== '') { graded++; if (q.dataset.ok === '1') ok++; } } });
    var el = c.querySelector('#lvScore'); if (!el) return;
    if (done < qs.length) { el.textContent = Lx('lv.quiz_progress', { d: done, n: qs.length }) + (graded ? ' · ' + Lx('lv.quiz_right', { ok: ok, n: graded }) : ''); return; }
    var pct = graded ? Math.round(ok * 100 / graded) : 100;
    el.innerHTML = '<b>' + esc(Lx('lv.quiz_result', { ok: ok, n: graded, p: pct })) + '</b> ' + esc(Lx(pct >= 80 ? 'lv.quiz_great' : pct >= 50 ? 'lv.quiz_ok' : 'lv.quiz_low')) + ' <button type="button" class="lv-link" id="lvQuizReset">' + esc(Lx('lv.retry')) + '</button>';
    el.className = 'lv-score ' + (pct >= 80 ? 'good' : pct >= 50 ? 'mid' : 'low');
    var r = c.querySelector('#lvQuizReset');
    if (r) r.onclick = function () { qs.forEach(function (q) { q.classList.remove('answered'); q.dataset.ok = ''; q.querySelectorAll('.lv-opt').forEach(function (b) { b.disabled = false; b.classList.remove('right', 'wrong', 'picked'); }); var fb = q.querySelector('.lv-qfb'); if (fb) fb.hidden = true; }); el.className = 'lv-score'; el.textContent = Lx('lv.quiz_pick'); };
  }

  function setImage(url, note, o) {
    o = o || {};
    var img = $('lvHeroImg'), blur = $('lvHeroBlur'), zoom = $('lvZoom'), empty = $('lvHeroEmpty'), media = $('lvMedia'); if (!img) return;
    if (url) { img.src = url; img.hidden = false; if (blur) { blur.src = url; blur.hidden = false; } if (zoom) zoom.hidden = false; empty.hidden = true; media.classList.add('has-img'); return; }
    img.hidden = true; img.removeAttribute('src'); if (blur) { blur.hidden = true; blur.removeAttribute('src'); } if (zoom) zoom.hidden = true; empty.hidden = false; media.classList.remove('has-img'); closeZoom();
    var n = $('lvHeroNote'); if (n) n.textContent = note || (o.working ? Lx('lv.img_making') : Lx('lv.no_img'));
    var b = $('lvRetryImage'); if (b) { b.hidden = !o.retry; b.disabled = !!o.working; }
  }
  function openZoom() {
    var img = $('lvHeroImg'); if (!img || img.hidden || !img.getAttribute('src')) return;
    closeZoom();
    var z = doc.createElement('div');
    z.className = 'lv-zoom'; z.setAttribute('role', 'dialog'); z.setAttribute('aria-modal', 'true'); z.setAttribute('aria-label', Lx('lv.img_alt'));
    z.innerHTML = '<img alt="' + esc(Lx('lv.img_alt')) + '"><button type="button" class="lv-zoom-x" aria-label="' + esc(Lx('app.dialog.dong')) + '">✕</button>';
    z.querySelector('img').src = img.src;
    z.addEventListener('click', closeZoom);
    state.zoomBack = doc.activeElement;
    doc.body.appendChild(z);
    if (!zoomKeys) { zoomKeys = true; doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && doc.querySelector('.lv-zoom')) { e.preventDefault(); closeZoom(); } }); }
    try { z.querySelector('.lv-zoom-x').focus(); } catch (e) {}
  }
  var zoomKeys = false;
  function closeZoom() {
    var z = doc.querySelector('.lv-zoom'); if (!z) return;
    z.remove();
    var b = state.zoomBack; state.zoomBack = null;
    if (b && b.isConnected) try { b.focus(); } catch (e) {}
  }
  var statusText = '';
  function setStatus(text) {
    statusText = s(text);
    var el = $('lvStatus'); if (!el) return;
    el.textContent = statusText; el.hidden = !statusText;
  }
  function setAudio(kind, url, note, o) {
    o = o || {};
    var a = $('lvAudio-' + kind), st = $('lvAudioStatus-' + kind), b = $('lvRetryAudio-' + kind); if (!st) return;
    if ((url || o.legacy) && state.audio.mode !== 'single') setMode('legacy');
    if (url) { a.src = url; a.hidden = false; st.textContent = note || ''; st.hidden = !note; if (b) b.hidden = true; return; }
    a.hidden = true; st.hidden = false; st.textContent = note || (o.working ? Lx('lv.audio_making') : Lx('lv.no_audio_short'));
    if (b) { b.hidden = !o.retry; b.disabled = !!o.working; }
  }

  function playerEl() { return $('lvAudioLesson'); }
  function setMode(mode) {
    state.audio.mode = mode;
    var lv = doc.querySelector('.lv'); if (lv) { lv.classList.toggle('lv-audio-single', mode === 'single'); lv.classList.toggle('lv-audio-legacy', mode === 'legacy'); lv.classList.toggle('lv-audio-pending', mode === 'pending'); }
    var p = $('lvPlayer'); if (p) p.hidden = mode === 'legacy';
    doc.querySelectorAll('.lv-legacy').forEach(function (x) { x.hidden = mode !== 'legacy'; });
  }
  function playerStatus(text, cls) { var st = $('lvAudioLessonStatus'); if (!st) return; st.textContent = text || ''; st.hidden = !text; st.className = 'lv-audio-status' + (cls ? ' ' + cls : ''); }
  var flashTimer = null;
  function flash(text) {
    var st = $('lvAudioLessonStatus'); if (!st) return;
    playerStatus(text, 'warn');
    clearTimeout(flashTimer); flashTimer = setTimeout(function () { var cur = $('lvAudioLessonStatus'); if (cur) playerStatus(cur.dataset.base || '', cur.dataset.cls || ''); }, 4500);
    toastMsg(text);
  }
  function toastMsg(text) {
    var toast = doc.querySelector('.lv-toast'); if (!toast) { toast = doc.createElement('div'); toast.className = 'lv-toast'; toast.setAttribute('role', 'status'); doc.body.appendChild(toast); }
    toast.textContent = text; toast.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { toast.classList.remove('show'); }, 3200);
  }
  function baseStatus(text, cls) { clearTimeout(flashTimer); var st = $('lvAudioLessonStatus'); if (st) { st.dataset.base = text || ''; st.dataset.cls = cls || ''; } playerStatus(text, cls); }
  function segEls(id) { return doc.querySelectorAll('[data-audio-segment-id="' + (root.CSS && CSS.escape ? CSS.escape(id) : id) + '"], [data-seg-host="' + (root.CSS && CSS.escape ? CSS.escape(id) : id) + '"]'); }
  function setPlaying(id, on) { if (id) segEls(id).forEach(function (x) { x.classList.toggle('playing', !!on); }); }
  function setNow(id) {
    var A = state.audio; if (A.nowId === id) return;
    if (A.nowId) segEls(A.nowId).forEach(function (x) { x.classList.remove('lv-now'); });
    A.nowId = id || ''; if (id) segEls(id).forEach(function (x) { x.classList.add('lv-now'); });
  }
  function markHeard(id) { segEls(id).forEach(function (x) { x.classList.add('heard'); }); }
  function playableSeg(id) {
    var A = state.audio, seg = A.map[id], Core = root.VipLessonCore;
    if (!seg) return null;
    var ok = Core && Core.segmentPlayable ? Core.segmentPlayable(seg, A.durationMs) : ((seg.timing_status === 'matched' || seg.timing_status === 'estimated') && seg.end_ms > seg.start_ms);
    return ok ? seg : null;
  }
  function refreshSegButtons() {
    var A = state.audio;
    doc.querySelectorAll('.lv [data-audio-segment-id]').forEach(function (b) {
      var id = b.dataset.audioSegmentId, single = A.mode === 'single', ok = single && A.url && playableSeg(id);
      b.classList.toggle('lv-seg-off', single && !!A.url && !ok);
      if (b.classList.contains('lv-seg')) b.hidden = !(single && A.url);
      if (b.classList.contains('lv-seg')) b.setAttribute('aria-label', Lx(ok ? 'lv.listen_seg' : 'lv.seg_off'));
    });
    doc.querySelectorAll('.lv [data-audio-from]').forEach(function (b) { b.hidden = !(A.mode === 'single' && A.url && playableSeg(b.dataset.audioFrom)); });
  }
  function onSegmentClick(el) {
    var A = state.audio, id = el.dataset.audioSegmentId;
    if (A.mode === 'single' && !(A.fallbackSpeak && !A.url)) {
      if (A.seg && A.seg.id === id) { finishSegment(false); return; }
      playSegment(id); return;
    }
    var text = el.dataset.text || el.dataset.say;
    if (A.mode === 'legacy' || A.fallbackSpeak) {
      if (!text) return;
      speak(text, el.dataset.lang || 'es-MX', el.dataset.gender); el.classList.add('playing'); setTimeout(function () { el.classList.remove('playing'); }, 900);
      if (el.classList.contains('lv-bubble')) el.classList.add('heard');
      return;
    }
    flash(Lx('lv.preparing_tap'));
  }
  function waitEvent(el, names, ms) {
    return new Promise(function (resolve) {
      var done = false, fin = function (ok) { if (done) return; done = true; names.forEach(function (n) { el.removeEventListener(n, h); }); clearTimeout(t); resolve(ok); };
      var h = function () { fin(true); }, t = setTimeout(function () { fin(false); }, ms);
      names.forEach(function (n) { el.addEventListener(n, h); });
    });
  }
  function playSegment(id, o) {
    o = o || {};
    var A = state.audio, el = playerEl();
    if (A.mode !== 'single') return false;
    if (!A.url || !el) { flash(Lx('lv.wait_audio')); return false; }
    var seg = playableSeg(id);
    if (!seg) { flash(Lx('lv.seg_unsynced')); return false; }
    stopSegmentState();
    var token = ++A.token, start = seg.start_ms / 1000;
    A.seg = { id: id, start: start, end: o.toEnd ? Infinity : seg.end_ms / 1000, token: token };
    setPlaying(id, true); setNow('');
    var ready = el.readyState >= 1;
    try {
      if (ready) { A.selfSeek = true; el.currentTime = start; }
      else el.muted = true;
      var pr = el.play();
      if (pr && pr.catch) pr.catch(function (err) { if (token !== A.token) return; el.muted = false; setPlaying(id, false); A.seg = null; flash(Lx('lv.play_blocked')); });
    } catch (e) { setPlaying(id, false); A.seg = null; el.muted = false; flash(Lx('lv.play_fail')); return false; }
    if (!ready) {
      waitEvent(el, ['loadedmetadata'], 10000).then(function (ok) {
        if (token !== A.token) { el.muted = false; return; }
        if (!ok) { el.muted = false; finishSegment(false); flash(Lx('lv.slow')); return; }
        A.selfSeek = true; el.currentTime = start;
        waitEvent(el, ['seeked'], 3000).then(function () { if (token === A.token) el.muted = false; });
      });
    }
    tick(token);
    return true;
  }
  function tick(token) {
    var A = state.audio, el = playerEl();
    if (!A.seg || A.seg.token !== token || !el) return;
    if (!el.paused && !el.seeking && !A.selfSeek && el.currentTime >= A.seg.end - 0.02) { finishSegment(true); return; }
    if (root.requestAnimationFrame) root.requestAnimationFrame(function () { tick(token); });
  }
  function stopSegmentState() {
    var A = state.audio;
    if (A.seg) { setPlaying(A.seg.id, false); A.seg = null; }
  }
  function finishSegment(completed) {
    var A = state.audio, el = playerEl(), seg = A.seg;
    if (!seg) return;
    A.seg = null; A.token++;
    if (el && !el.paused) { A.internalPause = true; try { el.pause(); } catch (e) {} A.internalPause = false; }
    setPlaying(seg.id, false);
    if (completed) markHeard(seg.id);
    else if (el && isFinite(seg.end) && el.currentTime - seg.start >= (seg.end - seg.start) * 0.6) markHeard(seg.id);
  }
  function lessonStartSec() {
    var A = state.audio, ms = Infinity;
    (A.timeline && A.timeline.segments || []).forEach(function (sg) { if (sg && sg.id && sg.id.indexOf('guide-') !== 0 && playableSeg(sg.id) && sg.start_ms < ms) ms = sg.start_ms; });
    return isFinite(ms) ? ms / 1000 : 0;
  }
  function skipIntro(el) {
    var start = lessonStartSec();
    if (start > 0 && el.currentTime < start - 0.05) { state.audio.selfSeek = true; el.currentTime = start; }
  }
  function playAll() {
    var A = state.audio, el = playerEl();
    if (!el || !A.url) { flash(Lx('lv.no_audio')); return; }
    stopSegmentState(); A.token++;
    if (el.ended) { A.selfSeek = true; el.currentTime = 0; }
    skipIntro(el);
    var pr = el.play(); if (pr && pr.catch) pr.catch(function (err) { flash(Lx('lv.play_blocked')); });
  }
  function stopAudio(silent) {
    var el = playerEl(), A = state.audio;
    if (A) { if (A.seg) setPlaying(A.seg.id, false); A.seg = null; A.token++; }
    if (el) { try { A.internalPause = true; el.pause(); } catch (e) {} A.internalPause = false; }
    if (!silent) setNow('');
  }
  function bindPlayer() {
    var el = playerEl(); if (!el || el._lvBound) return; el._lvBound = true;
    el.addEventListener('timeupdate', function () {
      var A = state.audio;
      if (A.seg) { if (!el.seeking && !A.selfSeek && el.currentTime >= A.seg.end - 0.02) finishSegment(true); return; }
      var t = el.currentTime * 1000, cur = '';
      if (A.timeline && !el.paused) (A.timeline.segments || []).some(function (sg) { if (playableSeg(sg.id) && t >= sg.start_ms && t < sg.end_ms) { cur = sg.id; return true; } return false; });
      setNow(cur);
    });
    el.addEventListener('seeking', function () { var A = state.audio; if (!A.selfSeek && A.seg) { setPlaying(A.seg.id, false); A.seg = null; A.token++; } });
    el.addEventListener('seeked', function () { state.audio.selfSeek = false; });
    el.addEventListener('play', function () { if (!state.audio.seg) skipIntro(el); });
    el.addEventListener('pause', function () { var A = state.audio; if (!A.internalPause && A.seg && !el.seeking) finishSegment(false); if (!A.seg) setNow(''); });
    el.addEventListener('ended', function () { if (state.audio.seg) finishSegment(true); setNow(''); });
    el.addEventListener('error', function () { if (state.audio.url) baseStatus(Lx('lv.file_error'), 'warn'); });
  }
  function armRetryTts(btn) {
    if (btn.dataset.armed !== '1') {
      btn.dataset.armed = '1'; btn.dataset.label = btn.textContent;
      btn.textContent = Lx('lv.confirm_tts');
      setTimeout(function () { if (btn.isConnected && btn.dataset.armed === '1') { btn.dataset.armed = ''; btn.textContent = btn.dataset.label || Lx('lv.redo_audio'); } }, 5000);
      return;
    }
    btn.dataset.armed = ''; btn.textContent = btn.dataset.label || Lx('lv.redo_audio');
    if (typeof state.opts.onRetryLessonAudio === 'function') state.opts.onRetryLessonAudio();
    else if (typeof state.opts.onRetryAudio === 'function') state.opts.onRetryAudio(btn.id.indexOf('lvRetryAudio-') === 0 ? btn.id.slice(13) : 'main');
  }
  function flagMixedVoices(read) {
    var Core = root.VipLessonCore, L = state.lesson, url = state.audio.url;
    if (!Core || !Core.checkLessonVoices) return;
    Promise.resolve(read()).then(function (rec) {
      if (!rec || state.lesson !== L) return null;
      return Core.checkLessonVoices(L, rec).then(function (wrong) {
        var b = $('lvRetryLessonAudio');
        if (!b || !wrong.length || state.lesson !== L || state.audio.url !== url) return;
        b.hidden = false; b.disabled = false;
        if (!rec.lastTtsStatus || rec.lastTtsStatus === 'ok') baseStatus(Lx('lv.voice_mixed'), 'warn');
      });
    }).catch(function () {});
  }
  function setLessonAudio(url, timeline, o) {
    o = o || {};
    var A = state.audio, el = playerEl();
    setMode('single');
    A.fallbackSpeak = !!o.fallbackSpeak;
    if (A.url !== (url || '')) { stopAudio(); A.url = url || ''; if (el) { if (url) el.src = url; else { el.removeAttribute('src'); try { el.load(); } catch (e) {} } } }
    A.timeline = timeline && typeof timeline === 'object' ? timeline : null;
    A.map = {};
    (A.timeline && Array.isArray(A.timeline.segments) ? A.timeline.segments : []).forEach(function (sg) { if (sg && sg.id) A.map[sg.id] = sg; });
    A.durationMs = (A.timeline && A.timeline.audio_duration_ms) || o.durationMs || 0;
    if (el) el.hidden = !url;
    var pa = $('lvPlayAll'); if (pa) pa.hidden = !url;
    var tl = A.timeline, sum = tl && tl.summary;
    var rs = $('lvRetrySync'); if (rs) { rs.hidden = !(url && o.canRetrySync && !o.syncing && (!tl || tl.alignment_status !== 'ok')); rs.disabled = !!o.syncing; }
    var rt = $('lvRetryLessonAudio'); if (rt) { rt.hidden = !(o.retry && !url && !o.working); rt.disabled = !!o.working; }
    var note = o.note;
    if (!note) {
      if (!url) note = o.working ? Lx('lv.making_one') : (o.fallbackSpeak ? Lx('lv.fallback') : Lx('lv.no_audio'));
      else if (o.syncing) note = Lx('lv.syncing');
      else if (!tl || tl.transcribe_status !== 'completed') note = Lx('lv.sync_incomplete');
      else if (tl.alignment_status === 'ok') note = '';
      else if (tl.alignment_status === 'partial' && sum) note = Lx('lv.synced_part', { ok: sum.playable != null ? sum.playable : sum.matched, n: sum.segments });
      else note = Lx('lv.no_match');
    }
    baseStatus(note, /⚠️/.test(note) ? 'warn' : '');
    refreshSegButtons();
    if (url && !o.syncing && !o.working && typeof state.opts.audioRecord === 'function') flagMixedVoices(state.opts.audioRecord);
  }

  function complete(id) { if (indexOfId(id) >= 0 && !state.done[id]) markDone(id, false); }
  function pending() { return state.steps.filter(function (x) { return !state.done[x.id]; }).map(function (x) { return x.id; }); }

  root.LessonView = { complete: complete, pending: pending, open: function (id) { var i = indexOfId(id); if (i >= 0) goTo(i, true); }, current: function () { return state.steps[state.cur] ? state.steps[state.cur].id : ''; }, progress: function (key) { return ls(function () { return JSON.parse(localStorage.getItem('vz_lv_prog_' + String(key).slice(0, 120)) || 'null'); }, null); }, render: render, setImage: setImage, setStatus: setStatus, setAudio: setAudio, audioNote: function (text) { baseStatus(text, 'warn'); }, speak: speak, correctIndex: correctIndex,
    setLessonAudio: setLessonAudio, playSegment: playSegment, stopAudio: stopAudio, playAll: playAll, audioState: function () { var A = state.audio; return { mode: A.mode, url: A.url, playing: A.seg ? A.seg.id : '', segments: Object.keys(A.map).length }; } };
})(typeof window !== 'undefined' ? window : globalThis);
