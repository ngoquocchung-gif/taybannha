const FEATURES = ['teacher', 'voice', 'interp'];
const DAY = 86400000;
const HDR = {
  'content-type': 'application/json; charset=utf-8',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type, x-app-key',
  'cache-control': 'no-store',
};
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: HDR });
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };

function cfg(env) {
  return {
    limit: num(env.FREE_LIMIT, 5),
    limitInterp: num(env.FREE_INTERP, 2),
    cycleMs: Math.max(1, num(env.CYCLE_DAYS, 30)) * DAY,
    cycleDays: Math.max(1, num(env.CYCLE_DAYS, 30)),
    maxRefunds: num(env.MAX_REFUNDS, 3),
    rateMax: num(env.RATE_MAX, 60),
  };
}

const limitOf = (c, feature) => (feature === 'interp' ? c.limitInterp : c.limit);

function view(row, c, now) {
  const used = { teacher: 0, voice: 0, interp: 0 };
  let cycleStart = 0, refunds = 0;
  if (row && row.cycle_start && now - row.cycle_start < c.cycleMs) {
    used.teacher = row.teacher; used.voice = row.voice; used.interp = row.interp || 0; cycleStart = row.cycle_start; refunds = row.refunds;
  }
  return { now, cycleStart, cycleDays: c.cycleDays, limit: c.limit, limits: { teacher: c.limit, voice: c.limit, interp: c.limitInterp }, used, refundsLeft: Math.max(0, c.maxRefunds - refunds) };
}

async function loadRow(db, device) {
  return db.prepare('SELECT device, cycle_start, teacher, voice, interp, refunds, hits, hits_window FROM pro_quota WHERE device = ?').bind(device).first();
}

async function ensureCycle(db, device, row, c, now) {
  if (row && row.cycle_start && now - row.cycle_start < c.cycleMs) return row;
  if (row) await db.prepare('UPDATE pro_quota SET cycle_start = ?, teacher = 0, voice = 0, interp = 0, refunds = 0, updated_at = ? WHERE device = ?').bind(now, now, device).run();
  else await db.prepare('INSERT OR IGNORE INTO pro_quota (device, cycle_start, teacher, voice, interp, refunds, updated_at, hits, hits_window) VALUES (?, ?, 0, 0, 0, 0, ?, 0, ?)').bind(device, now, now, now).run();
  return loadRow(db, device);
}

async function rateLimited(db, row, c, now) {
  if (!row) return false;
  const win = 10 * 60000;
  if (!row.hits_window || now - row.hits_window >= win) {
    await db.prepare('UPDATE pro_quota SET hits = 1, hits_window = ? WHERE device = ?').bind(now, row.device).run();
    return false;
  }
  if ((row.hits || 0) >= c.rateMax) return true;
  await db.prepare('UPDATE pro_quota SET hits = hits + 1 WHERE device = ?').bind(row.device).run();
  return false;
}

export async function handle(request, env, now = Date.now()) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HDR });
  const url = new URL(request.url);
  if (url.pathname === '/' || url.pathname === '/health') return json({ ok: true, service: 'eat-pro-quota' });
  if (url.pathname !== '/v1/quota' || request.method !== 'POST') return json({ ok: false, error: 'not_found' }, 404);
  if (env.APP_KEY && request.headers.get('x-app-key') !== env.APP_KEY) return json({ ok: false, error: 'forbidden' }, 403);
  if (!env.DB) return json({ ok: false, error: 'no_db' }, 500);
  let b;
  try { b = await request.json(); } catch (_) { return json({ ok: false, error: 'bad_json' }, 400); }
  const device = String((b && b.device) || '');
  if (!/^[a-f0-9]{64}$/.test(device)) return json({ ok: false, error: 'bad_device' }, 400);
  const action = String(b.action || 'status');
  const c = cfg(env);
  const db = env.DB;
  let row = await loadRow(db, device);
  if (await rateLimited(db, row, c, now)) return json({ ok: false, error: 'rate_limited' }, 429);

  if (action === 'status') return json({ ok: true, ...view(row, c, now) });

  if (action === 'consume') {
    const feature = String(b.feature || '');
    const session = String(b.session || '');
    if (!FEATURES.includes(feature)) return json({ ok: false, error: 'bad_feature' }, 400);
    if (!/^[\w.:-]{1,100}$/.test(session)) return json({ ok: false, error: 'bad_session' }, 400);
    const seen = await db.prepare('SELECT device FROM pro_sessions WHERE session = ?').bind(session).first();
    if (seen) return json({ ok: true, allowed: true, duplicate: true, ...view(await loadRow(db, device), c, now) });
    row = await ensureCycle(db, device, row, c, now);
    const res = await db.prepare(`UPDATE pro_quota SET ${feature} = ${feature} + 1, updated_at = ? WHERE device = ? AND ${feature} < ?`).bind(now, device, limitOf(c, feature)).run();
    const changed = (res && res.meta && res.meta.changes) || 0;
    if (!changed) return json({ ok: true, allowed: false, ...view(await loadRow(db, device), c, now) });
    await db.prepare('INSERT OR IGNORE INTO pro_sessions (session, device, feature, created_at, refunded) VALUES (?, ?, ?, ?, 0)').bind(session, device, feature, now).run();
    return json({ ok: true, allowed: true, ...view(await loadRow(db, device), c, now) });
  }

  if (action === 'refund') {
    const session = String(b.session || '');
    const s = await db.prepare('SELECT session, device, feature, created_at, refunded FROM pro_sessions WHERE session = ?').bind(session).first();
    const turns = Number(b.learner_turns) || 0, dur = Number(b.duration_sec);
    const v = view(row, c, now);
    const okRefund = s && s.device === device && !s.refunded && now - s.created_at < 10 * 60000 && turns === 0 && Number.isFinite(dur) && dur < 60
      && v.cycleStart && s.created_at >= v.cycleStart && v.refundsLeft > 0;
    if (!okRefund) return json({ ok: true, refunded: false, ...v });
    await db.prepare('UPDATE pro_sessions SET refunded = 1 WHERE session = ?').bind(session).run();
    await db.prepare(`UPDATE pro_quota SET ${s.feature} = MAX(0, ${s.feature} - 1), refunds = refunds + 1, updated_at = ? WHERE device = ?`).bind(now, device).run();
    return json({ ok: true, refunded: true, ...view(await loadRow(db, device), c, now) });
  }

  return json({ ok: false, error: 'bad_action' }, 400);
}

export default {
  async fetch(request, env, ctx) {
    try {
      const res = await handle(request, env);
      if (env.DB && ctx && ctx.waitUntil && Math.random() < 0.01) {
        ctx.waitUntil(env.DB.prepare('DELETE FROM pro_sessions WHERE created_at < ?').bind(Date.now() - 30 * DAY).run().catch(() => {}));
      }
      return res;
    } catch (e) {
      return json({ ok: false, error: 'server_error' }, 500);
    }
  },
};
