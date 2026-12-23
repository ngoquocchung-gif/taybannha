(function () {
  'use strict';
  const STEP = 0.02;
  function create(blob, durationMs, timeline, on) {
    const audio = new Audio(), url = URL.createObjectURL(blob), marks = new Map((timeline ? timeline.segments : []).filter((s) => s.verified).map((s) => [s.id, s]));
    let turn = 0, now = '', timer = 0, frame = 0;
    audio.preload = 'auto'; audio.src = url;
    const at = () => { const ms = audio.currentTime * 1000; for (const s of marks.values()) if (ms >= s.startMs && ms < s.endMs) return s.id; return ''; };
    function show(id) { if (id !== now) { now = id; on.segment(id); } }
    function clear() { clearTimeout(timer); cancelAnimationFrame(frame); }
    function halt() { turn++; clear(); if (!audio.paused) audio.pause(); show(''); on.state('stopped'); }
    const fail = (mine) => (e) => { if (mine === turn && e.name !== 'AbortError') { halt(); on.error(); } };
    function ready() {
      if (audio.readyState >= 1) return Promise.resolve();
      return new Promise((ok, bad) => { audio.addEventListener('loadedmetadata', ok, { once: true }); audio.addEventListener('error', () => bad(new Error('media')), { once: true }); audio.load(); });
    }
    function seek(ms) {
      return new Promise((ok) => { const to = ms / 1000; if (Math.abs(audio.currentTime - to) < STEP) { ok(); return; } audio.addEventListener('seeked', ok, { once: true }); audio.currentTime = to; });
    }
    async function start(fromMs, endMs, id) {
      const mine = ++turn; clear(); if (!audio.paused) audio.pause(); show(id || '');
      try {
        await ready(); if (mine !== turn) return;
        if (fromMs != null) { await seek(fromMs); if (mine !== turn) return; }
        await audio.play();
      } catch (e) { fail(mine)(e); return; }
      if (mine !== turn) return;
      on.state(id ? 'segment' : 'all');
      const watch = () => {
        if (mine !== turn) return;
        const ms = audio.currentTime * 1000;
        if (endMs != null && ms >= endMs - 8) { halt(); audio.currentTime = endMs / 1000; return; }
        if (!id) show(at());
        clearTimeout(timer);
        if (endMs != null) timer = setTimeout(watch, Math.max(4, Math.min(60, endMs - ms - 8)));
        else frame = requestAnimationFrame(watch);
      };
      watch();
    }
    audio.addEventListener('ended', () => { const mine = turn; halt(); if (mine + 1 === turn) audio.currentTime = 0; });
    const hidden = () => { if (document.hidden) halt(); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', halt);
    return {
      has: (id) => marks.has(id), count: marks.size, durationMs,
      segment(id) { const s = marks.get(id); if (!s) return; if (now === id && !audio.paused) halt(); else start(s.startMs, s.endMs, id); },
      toggle() { if (!audio.paused) { halt(); return; } start(null, null, ''); },
      restart() { start(0, null, ''); },
      stop: halt, playing: () => !audio.paused, position: () => audio.currentTime * 1000,
      destroy() { halt(); document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', halt); audio.removeAttribute('src'); URL.revokeObjectURL(url); },
    };
  }
  window.LessonPlayer = { create };
})();
