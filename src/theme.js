(function () {
  'use strict';
  const KEY = 'vz_theme';
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const listeners = [];
  const BAR = { light: '#f5f6fb', dark: '#0c0f1d' };
  function mode() {
    try { const v = JSON.parse(localStorage.getItem(KEY) || '"auto"'); return v === 'light' || v === 'dark' ? v : 'auto'; } catch (_) { return 'auto'; }
  }
  const resolve = (m) => (m === 'auto' ? (mq && mq.matches ? 'dark' : 'light') : m);
  function apply() {
    const r = resolve(mode()); const el = document.documentElement;
    if (el.dataset.theme !== r) el.dataset.theme = r;
    el.style.colorScheme = r;
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; (document.head || el).appendChild(meta); }
    meta.content = BAR[r];
    return r;
  }
  function notify() { const r = apply(); listeners.slice().forEach((f) => { try { f(r, mode()); } catch (e) { console.warn('[theme]', e); } }); }
  window.AppTheme = {
    KEY,
    mode,
    resolved: () => resolve(mode()),
    set(m) {
      m = m === 'light' || m === 'dark' ? m : 'auto';
      try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (_) {}
      notify();
    },
    onChange(fn) { if (typeof fn === 'function') listeners.push(fn); },
    apply,
  };
  apply();
  if (mq) { const f = () => { if (mode() === 'auto') notify(); }; if (mq.addEventListener) mq.addEventListener('change', f); else if (mq.addListener) mq.addListener(f); }
  window.addEventListener('storage', (e) => { if (!e.key || e.key === KEY) notify(); });
})();
