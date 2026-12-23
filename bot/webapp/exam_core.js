(function () {
  'use strict';
  const EX = window.EX = window.EX || {};
  const tg = window.AppWebView;
  if (tg) { try { tg.ready(); tg.expand(); } catch (_) {} }
  EX.session = (tg && tg.initData) || 'app-local';

  EX.$ = (id) => document.getElementById(id);
  EX.qs = (sel, root) => (root || document).querySelector(sel);
  EX.qsa = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  EX.esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  EX.nl = (v) => EX.esc(v).replace(/\n/g, '<br>');
  EX.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const Lx = (k, v) => window.AppI18n.t(k, v);
  EX.fmtTime = (sec) => { sec = Math.max(0, Math.round(sec)); const m = Math.floor(sec / 60), s = sec % 60; return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'); };
  EX.words = (t) => String(t || '').trim().split(/\s+/).filter(Boolean).length;
  EX.haptic = (k) => { try { tg && tg.HapticFeedback && tg.HapticFeedback.notificationOccurred(k || 'success'); } catch (_) {} };

  EX.LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (_) {} },
  };




  EX.canSpeak = () => !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
  EX.speak = function (text, lang, gender) {
    return new Promise((res) => {
      if (!EX.canSpeak()) return res(false);
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(String(text || ''));
        u.lang = lang || window.AppI18n.targetLocale(); u.rate = 0.95; u.gender = gender || '';
        const all = speechSynthesis.getVoices(), v = all.find((x) => x.lang.replace('_', '-') === u.lang) || all.find((x) => x.lang.slice(0, 2) === u.lang.slice(0, 2));
        if (!v) return res(false);
        u.voice = v;
        u.onstart = (e) => { const note = window.AppI18n.otherVoice(e.lang); if (note && !EX.voiceNoted) { EX.voiceNoted = true; EX.toast(note); } };
        u.onend = () => res(true); u.onerror = () => res(false);
        speechSynthesis.speak(u);
        setTimeout(() => res(true), Math.min(20000, 1500 + String(text || '').length * 90));
      } catch (_) { res(false); }
    });
  };
  EX.stopSpeak = () => { try { window.speechSynthesis && speechSynthesis.cancel(); } catch (_) {} };

  EX.b64 = async function (blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer()); let out = '';
    for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(out);
  };

  let toastT = null;
  EX.toast = function (msg, kind) {
    let el = EX.$('exToast');
    if (!el) { el = document.createElement('div'); el.id = 'exToast'; el.className = 'ex-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.className = 'ex-toast show ' + (kind || ''); el.textContent = msg;
    clearTimeout(toastT); toastT = setTimeout(() => { el.className = 'ex-toast'; }, 3200);
  };
  EX.sheet = function (html, opt) {
    opt = opt || {};
    EX.closeSheet();
    const wrap = document.createElement('div');
    wrap.className = 'ex-sheet-wrap'; wrap.id = 'exSheet';
    wrap.innerHTML = '<div class="ex-sheet' + (opt.wide ? ' wide' : '') + '" role="dialog" aria-modal="true">' + (opt.title ? '<div class="ex-sheet-h"><b>' + EX.esc(opt.title) + '</b><button class="ex-x" data-close aria-label="' + EX.esc(Lx('wp.close')) + '">✕</button></div>' : '') + '<div class="ex-sheet-b">' + html + '</div></div>';
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) { EX.closeSheet(); opt.onClose && opt.onClose(); } });
    document.body.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add('show'));
    return wrap.querySelector('.ex-sheet-b');
  };
  EX.closeSheet = function () { const w = EX.$('exSheet'); if (w) w.remove(); };
  EX.backSheet = function () {
    const w = EX.$('exSheet'); if (!w) return false;
    const no = w.querySelector('[data-no]');
    if (no) no.click(); else w.click();
    if (EX.$('exSheet') === w) EX.closeSheet();
    return true;
  };
  EX.confirm = function (title, msg, okText, danger) {
    return new Promise((res) => {
      const b = EX.sheet('<p class="ex-p">' + EX.nl(msg) + '</p><div class="ex-row end"><button class="ex-btn ghost" data-no>' + EX.esc(Lx('wp.cancel')) + '</button><button class="ex-btn ' + (danger ? 'danger' : 'pri') + '" data-yes>' + EX.esc(okText || Lx('wp.ok')) + '</button></div>', { title, onClose: () => res(false) });
      b.querySelector('[data-no]').onclick = () => { EX.closeSheet(); res(false); };
      b.querySelector('[data-yes]').onclick = () => { EX.closeSheet(); res(true); };
    });
  };
  EX.ring = function (value, max, label, sub, size) {
    size = size || 132; const r = size / 2 - 9, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, (Number(value) || 0) / max));
    return '<div class="ex-ring" style="width:' + size + 'px;height:' + size + 'px"><svg viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true"><circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" class="trk"/><circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" class="val" stroke-dasharray="' + (c * p).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 ' + size / 2 + ' ' + size / 2 + ')"/></svg><div class="ex-ring-t"><b>' + EX.esc(label) + '</b>' + (sub ? '<small>' + EX.esc(sub) + '</small>' : '') + '</div></div>';
  };
  EX.spark = function (vals, min, max, w, h) {
    vals = (vals || []).filter((v) => v != null && !isNaN(v)); w = w || 260; h = h || 56;
    if (vals.length < 2) return '';
    const sx = (i) => 6 + i * (w - 12) / (vals.length - 1), sy = (v) => h - 6 - ((v - min) / ((max - min) || 1)) * (h - 12);
    const pts = vals.map((v, i) => sx(i).toFixed(1) + ',' + sy(v).toFixed(1)).join(' ');
    return '<svg class="ex-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + pts + '"/>' + vals.map((v, i) => '<circle cx="' + sx(i).toFixed(1) + '" cy="' + sy(v).toFixed(1) + '" r="3"/>').join('') + '</svg>';
  };
  EX.bar = function (p, cls) { return '<span class="ex-bar ' + (cls || '') + '"><i style="width:' + Math.round(Math.max(0, Math.min(1, p)) * 100) + '%"></i></span>'; };

  const live = new Set();
  EX.onCleanup = (fn) => { live.add(fn); return fn; };
  EX.cleanup = () => { live.forEach((fn) => { try { fn(); } catch (_) {} }); live.clear(); try { EX.qsa('audio').forEach((a) => a.pause()); } catch (_) {} EX.stopSpeak(); };
  EX.countdown = function (endsAt, onTick, onEnd) {
    let done = false;
    const stop = () => { done = true; clearInterval(t); live.delete(stop); };
    const tick = () => { if (done) return; const s = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)); onTick && onTick(s); if (s <= 0 && !done) { stop(); onEnd && onEnd(); } };
    const t = setInterval(tick, 500); live.add(stop); tick();
    return { stop };
  };

  EX.norm = function (v) {
    return String(v == null ? '' : v).toLowerCase().replace(/[‘’`]/g, "'").replace(/[“”]/g, '"').replace(/[.,!?;:"()]/g, ' ').replace(/\s+/g, ' ').trim();
  };
})();
