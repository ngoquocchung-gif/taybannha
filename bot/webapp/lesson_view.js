(function (root) {
  'use strict';
  var doc = root.document;
  var state = { key: '', lesson: null, opts: {}, steps: [], done: {}, cur: 0, lock: -1, lockUntil: 0, ro: null };

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function ls(fn, fb) { try { return fn(); } catch (e) { return fb; } }
  function $(id) { return doc.getElementById(id); }
  function Lx(k, v) { return root.AppI18n.t(k, v); }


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
      next.classList.toggle('lv-finish', i >= n - 1);
    }
    var rootEl = doc.querySelector('.lv-pg'); if (rootEl) rootEl.setAttribute('data-sec', st.id);
  }
  function markNav(id) {
    doc.querySelectorAll('.lv-nav [data-go]').forEach(function (c) {
      var on = c.dataset.go === id; c.classList.toggle('on', on); c.setAttribute('aria-selected', on ? 'true' : 'false'); c.tabIndex = on ? 0 : -1;
      if (on) { try { c.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' }); } catch (e) {} }
    });
  }
  function indexOfId(id) { return state.steps.findIndex(function (x) { return x.id === id; }); }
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
    if (state.ro) { state.ro.disconnect(); state.ro = null; }
    if (root.ResizeObserver) { var w0 = -1; state.ro = new root.ResizeObserver(function () { var w = p.clientWidth; if (w !== w0) { w0 = w; fit(); } }); state.ro.observe(p); }
    if (!fitBound) {
      fitBound = true; root.addEventListener('resize', fit);
      doc.addEventListener('focusin', function () { setTimeout(fit, 350); });
      doc.addEventListener('focusout', function () { setTimeout(fit, 120); });
    }
  }


  function render(container, lesson, opts) {
    state.lesson = lesson; state.opts = opts; state.key = opts.key; state.steps = opts.sections.slice();
    loadDone();
    var steps = state.steps;
    container.innerHTML = '<div class="lv lv-pg lv-compact"><div class="lv-main"><header class="lv-top"><h2 class="lv-title" title="' + esc(lesson.title) + '">' + esc(lesson.title) + '</h2>'
      + '<nav class="lv-nav" role="tablist" aria-label="' + esc(Lx('lv.parts')) + '">' + steps.map(function (st, i) { return '<button type="button" role="tab" id="lv-t-' + st.id + '" aria-controls="lv-s-' + st.id + '" aria-selected="false" tabindex="-1" data-go="' + st.id + '"><span class="n">' + (i + 1) + '</span>' + st.icon + ' ' + esc(st.short) + '</button>'; }).join('') + '</nav></header>'
      + '<div class="lv-pager" id="lvPager" tabindex="0" aria-roledescription="carousel" aria-label="' + esc(Lx('lv.parts')) + '">'
      + steps.map(function (st, i) {
        return '<section class="lv-step lv-slide" id="lv-s-' + st.id + '" role="tabpanel" aria-roledescription="slide" aria-labelledby="lv-t-' + st.id + '" data-i="' + i + '"><div class="lv-slide-in">'
          + '<div class="lv-slide-head"><span class="lv-num">' + (i + 1) + '</span><span class="lv-step-title">' + st.icon + ' ' + esc(st.title) + '</span></div><div class="lv-step-body">' + st.html + '</div></div></section>';
      }).join('')
      + '</div><div class="lv-foot"><button type="button" class="lv-btn lv-btn-soft lv-prev" id="lvPrev" aria-label="' + esc(Lx('vz.l.prev')) + '">‹</button>'
      + '<div class="lv-pos" aria-live="polite"><b id="lvPos"></b><small id="lvPosName"></small></div><button type="button" class="lv-btn lv-next-btn" id="lvNext" aria-label="' + esc(Lx('vz.l.next')) + '">›</button></div></div></div>';
    if (!container._lvDelegated) { container._lvDelegated = true; container.addEventListener('click', onClick); }
    bindPager(container);
    var saved = loadPos(), first = saved >= 0 ? saved : Math.max(0, steps.findIndex(function (st) { return !state.done[st.id]; }));
    state.cur = first;
    updateProgress(); fit(); goTo(first, false); markNav(steps[first].id);
    root.requestAnimationFrame(fit);
  }
  function onClick(e) {
    var go = e.target.closest('.lv-nav [data-go]');
    if (go) goTo(indexOfId(go.dataset.go), true);
    else if (e.target.closest('#lvPrev')) goTo(state.cur - 1, true);
    else if (e.target.closest('#lvNext')) { if (state.cur >= state.steps.length - 1) state.opts.onFinish(); else goTo(state.cur + 1, true); }
  }
  function complete(id) { if (indexOfId(id) >= 0 && !state.done[id]) { state.done[id] = Date.now(); saveDone(); updateProgress(); } }
  function pending() { return state.steps.filter(function (x) { return !state.done[x.id]; }).map(function (x) { return x.id; }); }

  root.LessonView = { complete: complete, pending: pending, open: function (id) { var i = indexOfId(id); if (i >= 0) goTo(i, true); }, current: function () { return state.steps[state.cur] ? state.steps[state.cur].id : ''; }, progress: function (key) { return ls(function () { return JSON.parse(localStorage.getItem('vz_lv_prog_' + String(key).slice(0, 120)) || 'null'); }, null); }, render: render };
})(typeof window !== 'undefined' ? window : globalThis);
