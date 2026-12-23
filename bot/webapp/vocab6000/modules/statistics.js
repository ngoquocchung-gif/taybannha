import { Store } from './storage.js';
import { retention, retentionQuota } from './engine.js';
import { Vocab } from './vocabulary.js';
import { statusOf, adaptiveNewQuota } from './spaced-repetition.js';
import { dayKey } from './util.js';

export function counts() {
  const now = Date.now() / 1000;
  const c = { total: Vocab.index.length, new: 0, learning: 0, review: 0, mastered: 0, due: 0, favorites: 0, struggling: 0 };
  for (const rec of Object.values(Store.state.progress)) {
    if (rec.favorite) c.favorites++;
    if (!rec.reviews) continue;
    c[statusOf(rec)]++;
    if (rec.next_review && rec.next_review <= now) c.due++;
    if ((rec.lapses || 0) >= 2 && (rec.interval_days || 0) < 6) c.struggling++;
  }
  c.learned = c.learning + c.review + c.mastered;
  c.not_started = c.total - c.learned;
  return c;
}

export function byTopic() {
  const out = {};
  for (const t of Vocab.topics.topics) out[t.id] = { learned: 0, mastered: 0, total: t.count };
  for (const [id, rec] of Object.entries(Store.state.progress)) {
    if (!rec.reviews) continue;
    const m = Vocab.byId.get(id); if (!m) continue;
    out[m.topic_id].learned++;
    if (statusOf(rec) === 'mastered') out[m.topic_id].mastered++;
  }
  return out;
}

export function byBranch(bid) {
  const words = Vocab.index.filter((w) => w.branch_id === bid);
  let learned = 0; const cefr = {};
  const unlearned = [];
  for (const w of words) {
    cefr[w.cefr] = (cefr[w.cefr] || 0) + 1;
    const r = Store.rec(w.id);
    if (r && r.reviews) learned++; else unlearned.push(w);
  }
  return { total: words.length, learned, cefr, unlearned };
}

export function streak() {
  const days = new Set(Object.entries(Store.state.daily).filter(([, d]) => d.new_count || d.review_count).map(([k]) => k));
  if (!days.size) return 0;
  let cur = new Date(dayKey() + 'T00:00:00Z');
  if (!days.has(cur.toISOString().slice(0, 10))) cur = new Date(cur.getTime() - 86400000);
  let n = 0;
  while (days.has(cur.toISOString().slice(0, 10))) { n++; cur = new Date(cur.getTime() - 86400000); }
  return n;
}

export function skillScores() {
  const out = {};
  for (const k of ['vocabulary', 'listening', 'speaking']) {
    if (Store.mode === 'server' && Store.state.serverSkills && Store.state.serverSkills[k]?.attempts && !(Store.state.skills[k] || []).length) {
      out[k] = Store.state.serverSkills[k]; continue;
    }
    const arr = Store.state.skills[k] || [];
    out[k] = { attempts: arr.length, score: arr.length ? Math.round((100 * arr.reduce((a, b) => a + b, 0)) / arr.length) : null };
  }
  return out;
}

export const CHECK_PER_DAY = 10;

export async function todaySession() {
  const plan = await Vocab.getPlan();
  const now = Date.now() / 1000;
  const goal = Number(Store.state.settings.daily_goal || 20);
  const due = Object.values(Store.state.progress).filter((r) => r.reviews && r.next_review && r.next_review <= now).sort((a, b) => a.next_review - b.next_review).map((r) => r.word_id);
  const c = counts();
  let { quota, reason } = adaptiveNewQuota(goal, due.length, c.struggling);
  const [ret, retN] = retention(Store.state.events.filter((e) => e.ts >= now - 7 * 86400), now);
  [quota, reason] = retentionQuota(quota, reason, goal, ret);
  const skip = new Set(((Store.state.smart && Store.state.smart.placement) || {}).skip_levels || []);
  const learnedToday = (Store.state.daily[dayKey()] || {}).new_count || 0;
  const remaining = Math.max(0, quota - learnedToday);
  const fresh = [], check = [];
  for (const id of plan.order) {
    if (fresh.length >= remaining && (!skip.size || check.length >= CHECK_PER_DAY)) break;
    const r = Store.rec(id);
    if (r && r.reviews) continue;
    if (skip.has(Vocab.byId.get(id).cefr)) { if (check.length < CHECK_PER_DAY) check.push(id); continue; }
    if (fresh.length < remaining) fresh.push(id);
  }
  const started = c.learned;
  const planDay = Math.min(300, Math.floor(started / 20) + 1);
  return { due, fresh, check, quota, reason, goal, learnedToday, planDay, phase: Math.floor((planDay - 1) / 75) + 1, plan, retention: ret, retentionN: retN, skipLevels: [...skip] };
}

export function series(days = 30) {
  const out = [];
  const end = new Date(dayKey() + 'T00:00:00Z');
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 86400000).toISOString().slice(0, 10);
    const x = Store.state.daily[d] || {};
    out.push({ day: d, new: x.new_count || 0, review: x.review_count || 0, seconds: x.seconds || 0, correct: x.correct || 0, wrong: x.wrong || 0 });
  }
  return out;
}

export function aggregate(daysArr, size) {
  const out = [];
  for (let i = 0; i < daysArr.length; i += size) {
    const chunk = daysArr.slice(i, i + size);
    out.push({ day: chunk[0].day, new: chunk.reduce((a, x) => a + x.new, 0), review: chunk.reduce((a, x) => a + x.review, 0), seconds: chunk.reduce((a, x) => a + x.seconds, 0) });
  }
  return out;
}
