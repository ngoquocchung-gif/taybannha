'use strict';
(function (root) {
  const LIMIT_KEY = 'vz_tts_limit', USED_KEY = 'vz_tts_used', PAUSE_KEY = 'vz_tts_pause';
  const PAUSE_MS = 60 * 60000, CHOICES = [10, 25, 50, 100];
  const jobs = new Map(), subs = new Set();
  let tail = Promise.resolve();

  const ls = () => root.localStorage;
  const get = (k, d) => { try { const v = ls().getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } };
  const set = (k, v) => { try { ls().setItem(k, JSON.stringify(v)); } catch (e) { console.warn('[tts-queue]', e); } };
  const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
  const base = () => { const p = root.AppProduct || {}; return Number((p.tts || {}).dailyRequests) || CHOICES[0]; };
  const limit = () => { const n = Number(get(LIMIT_KEY, 0)); return CHOICES.includes(n) ? n : base(); };
  const used = () => { const u = get(USED_KEY, null); return u && u.day === today() ? Number(u.n) || 0 : 0; };
  const pausedUntil = () => { const t = Number(get(PAUSE_KEY, 0)); return t > Date.now() ? t : 0; };
  const fail = (kind, extra) => Object.assign(new Error(kind), { kind }, extra);
  function emit() { subs.forEach((f) => { try { f(); } catch (e) { console.warn('[tts-queue]', e); } }); }

  function check(cost) {
    const until = pausedUntil();
    if (until) throw fail('tts_paused', { until });
    if (used() + cost > limit()) throw fail('tts_budget', { limit: limit() });
  }
  function spend() { check(1); set(USED_KEY, { day: today(), n: used() + 1 }); emit(); }
  function pause() { set(PAUSE_KEY, Date.now() + PAUSE_MS); emit(); }

  function run(key, work, signal) {
    if (jobs.has(key)) return jobs.get(key);
    const job = tail.then(() => new Promise((ok, no) => {
      const stop = () => no(fail('cancelled'));
      if (signal && signal.aborted) { stop(); return; }
      if (signal) signal.addEventListener('abort', stop, { once: true });
      check(1);
      work({ spend, pause }).then(ok, no);
    }));
    jobs.set(key, job);
    tail = job.catch(() => {});
    const clear = () => { jobs.delete(key); emit(); };
    job.then(clear, clear);
    emit();
    return job;
  }

  root.AppTts = {
    run, limit, used, pausedUntil, CHOICES, busy: (key) => jobs.has(key), size: () => jobs.size,
    setLimit(n) { if (CHOICES.includes(n)) { set(LIMIT_KEY, n); emit(); } },
    resume() { set(PAUSE_KEY, 0); emit(); },
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
})(typeof window === 'undefined' ? globalThis : window);
