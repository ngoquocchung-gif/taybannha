(function () {
  'use strict';
  if (window.LearningEvents) return;
  const KEY = 'vz_learning_events_pending_v1';
  const MAX_PENDING = 50;
  const MAX_ATTEMPTS = 8;

  function load() {
    try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; }
  }
  function save(list) { try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_PENDING))); } catch (_) {  } }
  const session = () => (window.AppWebView && window.AppWebView.initData) || 'app-local';

  async function post(path, body) {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-App-Session': session() }, body: JSON.stringify(body) });
    let j = null; try { j = await r.json(); } catch (_) {  }
    return { status: r.status, body: j };
  }

  const ID_RX = /^[A-Za-z0-9][A-Za-z0-9:_.\-]{5,119}$/;
  function normalize(p) {
    if (!p || typeof p !== 'object') return null;
    const ev = {};
    for (const k of ['event_id', 'source_module', 'source_ref', 'activity_type', 'skill', 'target_type', 'target_key', 'outcome', 'level']) if (p[k] != null && p[k] !== '') ev[k] = String(p[k]).slice(0, 160);
    for (const k of ['score', 'max_score', 'duration_seconds']) if (typeof p[k] === 'number' && isFinite(p[k])) ev[k] = p[k];
    if (p.metadata && typeof p.metadata === 'object') ev.metadata = p.metadata;
    let t = Number(p.occurred_at) || Date.now();
    if (t > 1e11) t = t / 1000;
    ev.occurred_at = Math.round(t);
    if (!ev.event_id) ev.event_id = String(ev.source_module || 'ev') + ':' + (ev.source_ref || (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)));
    ev.event_id = ev.event_id.replace(/[^A-Za-z0-9:_.\-]/g, '-').slice(0, 120);
    if (ev.source_ref) ev.source_ref = ev.source_ref.replace(/[^A-Za-z0-9:_.\-]/g, '-');
    if (!ID_RX.test(ev.event_id) || !ev.source_module || !ev.activity_type) return null;
    return ev;
  }

  async function sendOne(ev) {
    try {
      const r = await post('/api/learning/activity', ev);
      if (r.status === 200 && r.body && r.body.ok) return 'ok';
      if (r.status === 400) return 'drop';
      return 'retry';
    } catch (_) { return 'retry'; }
  }

  let running = null, again = false;
  function flush() {
    if (running) { again = true; return running; }
    running = (async () => {
      do {
        again = false;
        const batch = load();
        const done = new Set(), bumped = new Map();
        for (const it of batch) {
          if (!it || !it.ev) continue;
          const res = await sendOne(it.ev);
          if (res === 'retry') bumped.set(it.ev.event_id, (it.n || 0) + 1);
          else done.add(it.ev.event_id);
        }
        const next = load().filter((it) => it && it.ev && !done.has(it.ev.event_id)).map((it) => (bumped.has(it.ev.event_id) ? Object.assign({}, it, { n: bumped.get(it.ev.event_id) }) : it)).filter((it) => (it.n || 0) < MAX_ATTEMPTS);
        save(next);
        if (bumped.size) break;
      } while (again);
      return load().length;
    })().finally(() => { running = null; });
    return running;
  }

  function record(payload) {
    const ev = normalize(payload);
    if (!ev) return { ok: false, error: 'invalid' };
    const q = load();
    if (!q.some((it) => it && it.ev && it.ev.event_id === ev.event_id)) { q.push({ ev, n: 0, at: Date.now() }); save(q); }
    flush().catch(() => {});
    return { ok: true, event_id: ev.event_id };
  }

  async function snapshot(module, data) {
    try { const r = await post('/api/learning/state', Object.assign({}, data || {}, { module })); return r.status === 200; } catch (_) { return false; }
  }

  window.LearningEvents = { record, flush, snapshot, pending: () => load().length, KEY, _normalize: normalize };
  setTimeout(() => { if (load().length) flush().catch(() => {}); }, 1500);
})();
