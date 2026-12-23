import { dayKey, Lx } from './util.js';

export const ACTIVITIES = {
  flashcard: ['recall', true], mc_meaning: ['recognition', true], image_pick: ['recognition', true], quick_check: ['recognition', true],
  semantic_pick: ['recognition', true], listen_pick: ['listening', true], minimal_pair: ['listening', false], dictation: ['listening', true],
  contrast_choice: ['contrast', true], type_word: ['recall', true], cloze_type: ['recall', true], image_type: ['recall', true],
  reverse_map: ['recall', true], topic_recall: ['recall', true], palace_recall: ['recall', true], pron_say: ['pronunciation', false],
  stress_pick: ['pronunciation', false], sentence: ['production', true], speak_answer: ['production', true], chat_use: ['communication', true],
  placement: ['recognition', false], error_fix: ['recall', false],
};
const RECOGNITION = new Set(['recognition', 'listening', 'contrast']);
const OBJECTIVE = new Set(['recall', 'production', 'communication']);
const FAST_SLOW = { recognition: [3000, 8000], listening: [4000, 10000], contrast: [4000, 10000], recall: [5000, 12000], production: [20000, 90000], communication: [20000, 90000], pronunciation: [5000, 15000] };
export const STATES = ['NEW', 'ENCOUNTERED', 'RECOGNIZED', 'RECALLED', 'PRODUCTIVE', 'COMMUNICATIVE'];
export const STATE_VI = Lx.map({ NEW: '@@v6.engine.chua_gap', ENCOUNTERED: '@@v6.engine.da_gap', RECOGNIZED: '@@v6.engine.nhan_biet', RECALLED: '@@v6.app.tu_nho_lai', PRODUCTIVE: '@@v6.engine.dung_trong_cau', COMMUNICATIVE: '@@v6.engine.dung_khi_giao_tiep' });
export const STATE_COLOR = { NEW: '#94a3b8', ENCOUNTERED: '#cbd5e1', RECOGNIZED: '#60a5fa', RECALLED: '#22c55e', PRODUCTIVE: '#f59e0b', COMMUNICATIVE: '#a855f7' };
const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
const DECAY = -0.5, FACTOR = 19 / 81;
export const RATING = { again: 1, hard: 2, good: 3, easy: 4 };
export const ERROR_CATEGORIES = Lx.map({ vocabulary: '@@v6.engine.tu_vung', grammar: '@@v6.engine.ngu_phap', pronunciation: '@@v6.engine.phat_am', listening: '@@v6.app.nghe', structure: '@@v6.engine.cau_truc_cau', confusion: '@@v6.engine.nham_lan_tu', communication: '@@v6.app.giao_tiep' });
const ERROR_INTERVALS = [1, 3, 7, 14, 30];

export function r(x, nd = 4) { const m = 10 ** nd; return Math.floor(x * m + 0.5) / m; }
export const skillOf = (activity) => (ACTIVITIES[activity] || ['recall', false])[0];
export const schedules = (activity) => (ACTIVITIES[activity] || ['', false])[1];

export function gradeFor(correct, rtMs = null, confidence = null, hint = 0, skill = 'recall') {
  if (!correct) return 'again';
  hint = Number(hint || 0);
  const [fast, slow] = FAST_SLOW[skill] || [5000, 12000];
  if (hint >= 2 || confidence === 1) return 'hard';
  if (hint === 1 || confidence === 2 || (rtMs !== null && rtMs !== undefined && rtMs > slow)) return 'good';
  if (confidence === 3 && rtMs !== null && rtMs !== undefined && rtMs <= fast) return 'easy';
  return 'good';
}

function d0(g) { return Math.min(10, Math.max(1, W[4] - (g - 3) * W[5])); }

export function fsrsNext(state, grade, now) {
  const g = RATING[grade];
  let s = state.stability, d = state.difficulty;
  const last = state.last_review;
  if (!s || !d || !last) { s = W[g - 1]; d = d0(g); }
  else {
    const t = Math.max(0, (now - last) / 86400);
    const R = (1 + FACTOR * t / s) ** DECAY;
    if (g === 1) s = Math.min(s, W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * Math.exp(W[14] * (1 - R)));
    else {
      const bonus = (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1);
      s = s * (Math.exp(W[8]) * (11 - d) * s ** -W[9] * (Math.exp(W[10] * (1 - R)) - 1) * bonus + 1);
    }
    d = d - W[6] * (g - 3);
    d = Math.min(10, Math.max(1, W[7] * d0(4) + (1 - W[7]) * d));
  }
  s = r(Math.max(0.1, s)); d = r(d);
  if (g === 1) return { stability: s, difficulty: d, interval_days: 0, next_review: now + 600 };
  const iv = Math.min(3650, Math.max(1, Math.floor(s + 0.5)));
  return { stability: s, difficulty: d, interval_days: iv, next_review: now + iv * 86400 };
}

export function masteryFrom(events, progress) {
  const out = {};
  const slot = (w) => out[w] || (out[w] = { recog_ok: 0, recog_n: 0, recall_ok: 0, recall_n: 0, obj: new Set(), self: new Set(), prod_ok: 0, prod_n: 0, comm_ok: 0, comm_n: 0,
    listen_ok: 0, listen_n: 0, pron_ok: 0, pron_n: 0, last_listen_wrong: 0, last_listen_ok: 0, last_pron_wrong: 0, last_pron_ok: 0, events: 0 });
  for (const p of progress) if (p.reviews) { const s = slot(p.word_id); s.legacy = 1; if (p.correct) { s.recog_ok += 1; s.recog_n += 1; } }
  for (const e of events) {
    if (!e.word_id) continue;
    const s = slot(e.word_id); s.events += 1;
    const sk = skillOf(e.activity), ok = !!e.correct, day = dayKey(e.ts);
    if (e.self) { if (ok) { s.self.add(day); s.recog_ok += 1; } s.recog_n += 1; continue; }
    if (RECOGNITION.has(sk)) { s.recog_n += 1; s.recog_ok += ok ? 1 : 0; }
    if (sk === 'listening') { s.listen_n += 1; s.listen_ok += ok ? 1 : 0; s[ok ? 'last_listen_ok' : 'last_listen_wrong'] = e.ts; }
    if (sk === 'pronunciation') { s.pron_n += 1; s.pron_ok += ok ? 1 : 0; s[ok ? 'last_pron_ok' : 'last_pron_wrong'] = e.ts; }
    if (OBJECTIVE.has(sk)) { s.recall_n += 1; s.recall_ok += ok ? 1 : 0; if (ok) s.obj.add(day); }
    if (sk === 'production') { s.prod_n += 1; s.prod_ok += ok ? 1 : 0; }
    if (sk === 'communication') { s.comm_n += 1; s.comm_ok += ok ? 1 : 0; }
  }
  for (const s of Object.values(out)) {
    const days = new Set([...s.obj, ...s.self]);
    const recalled = s.obj.size >= 1 && days.size >= 2;
    const recognized = s.recog_ok >= 1 || s.obj.size > 0;
    let level = 1;
    if (recognized) level = 2;
    if (recognized && recalled) level = 3;
    if (level >= 3 && s.prod_ok >= 1) level = 4;
    if (level >= 4 && s.comm_ok >= 1) level = 5;
    s.state = STATES[level]; s.recall_days = days.size; s.obj_days = s.obj.size; s.self_days = s.self.size;
    delete s.obj; delete s.self;
  }
  return out;
}

export function errorTransition(state, correct, day, now) {
  const fix = [...(state.fix_days || [])];
  const count = Number(state.count || 0);
  if (!correct) return { count: count + 1, fix_days: [], status: count ? 'practicing' : 'new', next_review: now + 600, last_seen: now };
  if (!fix.includes(day)) fix.push(day);
  const n = fix.length;
  const status = n >= 3 ? 'resolved' : (n >= 2 ? 'improving' : 'practicing');
  return { count, fix_days: fix, status, next_review: now + ERROR_INTERVALS[Math.min(n, ERROR_INTERVALS.length - 1)] * 86400 };
}

export function retention(events, now, days = 7, minN = 20) {
  const since = now - days * 86400;
  const rel = events.filter((e) => e.ts >= since && e.interval_before && e.interval_before >= 1 && !e.self && schedules(e.activity));
  if (rel.length < minN) return [null, rel.length];
  return [r(rel.reduce((a, e) => a + (e.correct ? 1 : 0), 0) / rel.length, 3), rel.length];
}

export function retentionQuota(quota, reason, goal, ret) {
  if (ret !== null && ret < 0.75 && quota > Math.max(5, Math.floor(goal / 2))) return [Math.max(5, Math.floor(goal / 2)), Lx('v6.engine.ty_le_nho_7_ngay_qua', { num: Math.round(ret * 100) })];
  return [quota, reason];
}

export function levelFor(events, now, setting = 'auto') {
  if (['1', '2', '3'].includes(String(setting))) return Number(setting);
  const [ret] = retention(events, now, 14, 30);
  const rec = events.filter((e) => e.ts >= now - 14 * 86400 && ['recall', 'production'].includes(skillOf(e.activity)) && !e.self);
  const acc = rec.length >= 30 ? rec.reduce((a, e) => a + (e.correct ? 1 : 0), 0) / rec.length : null;
  if (ret !== null && ret >= 0.9 && acc !== null && acc >= 0.85) return 3;
  if (ret !== null && ret >= 0.8 && acc !== null && acc >= 0.7) return 2;
  return 1;
}

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
const SIZES = { A1: 900, A2: 1200, B1: 1500, B2: 1500, C1: 900 };
export const PLACEMENT = { perLevel: 8, skip: 7, guess: 0.25 };

export function placementScore(answers, idx) {
  const by = {};
  for (const a of answers) {
    const m = idx[a.word_id];
    if (!m) continue;
    const b = by[m.cefr] || (by[m.cefr] = { n: 0, ok: 0 });
    b.n += 1; b.ok += a.chosen === a.word_id ? 1 : 0;
  }
  const levels = {}, skip = [];
  for (const lv of LEVELS) levels[lv] = by[lv] || { n: 0, ok: 0 };
  for (const lv of LEVELS) { const b = levels[lv]; if (b.n >= PLACEMENT.perLevel && b.ok >= PLACEMENT.skip) skip.push(lv); else break; }
  let est = 0;
  for (const [lv, b] of Object.entries(levels)) {
    if (!b.n) continue;
    const known = Math.max(0, (b.ok / b.n - PLACEMENT.guess) / (1 - PLACEMENT.guess));
    b.known_estimate = r(known, 2);
    est += Math.round(known * SIZES[lv]);
  }
  return { levels, skip_levels: skip, estimated_known: est };
}

export function weekStart(day) {
  const d = new Date(day + 'T00:00:00Z');
  const wd = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - wd * 86400000).toISOString().slice(0, 10);
}
function addDays(day, n) { return new Date(new Date(day + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10); }

export function weeklyFrom(events, progress, week, now, idx, tz = 7) {
  const days = new Set(Array.from({ length: 7 }, (_, i) => addDays(week, i)));
  const last = addDays(week, 6);
  const wk = events.filter((e) => days.has(dayKey(e.ts, tz)));
  const before = events.filter((e) => dayKey(e.ts, tz) < week);
  const mAll = masteryFrom(events.filter((e) => dayKey(e.ts, tz) <= last), progress);
  const seen = new Set(before.filter((e) => e.word_id).map((e) => e.word_id));
  const newWords = new Set(wk.filter((e) => e.word_id && !seen.has(e.word_id)).map((e) => e.word_id));
  const skills = {};
  for (const sk of ['recognition', 'recall', 'listening', 'pronunciation', 'production', 'communication']) {
    const xs = wk.filter((e) => skillOf(e.activity) === sk && !e.self);
    skills[sk] = { n: xs.length, ok: xs.reduce((a, e) => a + (e.correct ? 1 : 0), 0) };
  }
  const st = Object.values(mAll);
  const strong = st.filter((s) => STATES.indexOf(s.state) >= 3).length;
  const weak = st.filter((s) => s.recall_n + s.recog_n >= 3 && (s.recall_ok + s.recog_ok) / (s.recall_n + s.recog_n) < 0.6).length;
  const due = progress.filter((p) => p.reviews && p.next_review && p.next_review <= now).length;
  const topics = {};
  for (const w of newWords) { const m = idx[w]; if (m) topics[m.topic_id] = (topics[m.topic_id] || 0) + 1; }
  const topTopics = Object.fromEntries(Object.entries(topics).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 5));
  const endTs = Math.min(now, Date.parse(addDays(week, 7) + 'T00:00:00Z') / 1000 - tz * 3600);
  const [ret, retN] = retention(events.filter((e) => e.ts <= endTs), endTs, 7, 1);
  return { week, total_learned: st.filter((s) => STATES.indexOf(s.state) >= 1).length, new_words: newWords.size, strong, weak, due, skills,
    active_days: new Set(wk.map((e) => dayKey(e.ts, tz))).size, topics: topTopics, attempts: wk.length, retention: ret, retention_n: retN };
}

export function nextWeekGoal(rep, dailyGoal) {
  if (rep.retention !== null && rep.retention < 0.75) return { new_per_day: Math.max(5, Math.floor(dailyGoal / 2)), focus_vi: Lx('v6.engine.ty_le_nho_thap_giam_tu') };
  if (rep.due > dailyGoal * 3) return { new_per_day: Math.max(5, Math.floor(dailyGoal / 2)), focus_vi: Lx('v6.engine.con_nhieu_tu_den_han_danh') };
  const sk = rep.skills;
  const cands = ['listening', 'production', 'pronunciation'].filter((k) => sk[k].n >= 5);
  let weakest = null, best = Infinity;
  for (const k of cands) { const v = sk[k].ok / sk[k].n; if (v < best) { best = v; weakest = k; } }
  const focus = { listening: Lx('v6.engine.luyen_nghe_nhieu_hon_listening_cap'), production: Lx('v6.engine.tu_dat_cau_voi_cac_tu'), pronunciation: Lx('v6.engine.luyen_phat_am_va_cap_am') }[weakest] || Lx('v6.engine.giu_nhip_hoc_deu_moi_ngay');
  return { new_per_day: dailyGoal, focus_vi: focus };
}

export const METRICS = Lx.map({
  recognition_rate: ['@@v6.engine.ty_le_nhan_biet', '@@v6.engine.so_cau_nhan_biet_dung_tong', 20],
  recall_accuracy: ['@@v6.engine.do_chinh_xac_tu_nho_lai', '@@v6.engine.so_lan_tu_nho_go_dung', 20],
  delayed_recall: ['@@v6.engine.nho_lai_sau_thoi_gian_dai', '@@v6.engine.ty_le_dung_o_cac_lan', 15],
  productive_vocabulary: ['@@v6.engine.von_tu_su_dung_duoc', '@@v6.engine.so_tu_dat_muc_dung_trong', 0],
  listening_comprehension: ['@@v6.engine.hieu_khi_nghe', '@@v6.engine.so_cau_nghe_dung_tong_cau', 15],
  pronunciation_progress: ['@@v6.engine.tien_bo_phat_am', '@@v6.engine.ty_le_khop_phat_am_14', 10],
  speaking_performance: ['@@v6.engine.noi', '@@v6.engine.ty_le_cau_noi_cau_tu', 10],
  conversation_completion: ['@@v6.engine.hoan_thanh_hoi_thoai', '@@v6.engine.so_cuoc_hoi_thoai_ai_da', 1],
  retention_rate: ['@@v6.engine.ty_le_ghi_nho', '@@v6.engine.ty_le_dung_khi_on_cac', 20],
  novel_use: ['@@v6.engine.dung_tu_trong_tinh_huong_moi', '@@v6.engine.so_tu_nguoi_hoc_tu_dung', 0],
});
function rate(xs) { return [xs.length ? r(xs.reduce((a, e) => a + (e.correct ? 1 : 0), 0) / xs.length, 3) : null, xs.length]; }

export function analyticsFrom(events, progress, now, chats = [0, 0], novel = 0) {
  const m = masteryFrom(events, progress);
  const d30 = now - 30 * 86400, d14 = now - 14 * 86400;
  const recent = events.filter((e) => e.ts >= d30 && !e.self);
  const vals = {
    recognition_rate: rate(recent.filter((e) => RECOGNITION.has(skillOf(e.activity)))),
    recall_accuracy: rate(recent.filter((e) => skillOf(e.activity) === 'recall')),
    delayed_recall: rate(events.filter((e) => (e.interval_before || 0) >= 7 && !e.self && schedules(e.activity))),
    productive_vocabulary: [Object.values(m).filter((s) => STATES.indexOf(s.state) >= 4).length, null],
    listening_comprehension: rate(recent.filter((e) => skillOf(e.activity) === 'listening')),
    speaking_performance: rate(recent.filter((e) => skillOf(e.activity) === 'production')),
    retention_rate: rate(recent.filter((e) => (e.interval_before || 0) >= 1 && schedules(e.activity))),
    conversation_completion: [chats[0] ? r(chats[1] / chats[0], 3) : null, chats[0]],
    novel_use: [novel, null],
  };
  const pn = events.filter((e) => skillOf(e.activity) === 'pronunciation' && e.ts >= d14);
  const po = events.filter((e) => skillOf(e.activity) === 'pronunciation' && e.ts >= d14 - 14 * 86400 && e.ts < d14);
  const [a, na] = rate(pn), [b, nb] = rate(po);
  vals.pronunciation_progress = [a !== null && b !== null && na >= 10 && nb >= 10 ? r((a - b) * 100, 1) : null, Math.min(na, nb)];
  const out = {};
  for (const [k, [label, formula, minN]] of Object.entries(METRICS)) {
    const [v, n] = vals[k];
    const enough = n === null || n >= Math.max(1, minN);
    out[k] = { label_vi: label, formula_vi: formula, value: enough ? v : null, n, min_n: minN, note_vi: enough ? null : Lx('v6.engine.chua_du_du_lieu_can_it', { minN, num: n }) };
  }
  const counts = Object.fromEntries(STATES.slice(1).map((s) => [s, 0]));
  for (const s of Object.values(m)) counts[s.state] += 1;
  out.states = counts;
  return out;
}

export const BADGES = Lx.map([
  ['recall_50', '@@v6.engine.nho_lai_50_tu', 'states', 'RECALLED', 50], ['recall_300', '@@v6.engine.nho_lai_300_tu', 'states', 'RECALLED', 300],
  ['productive_10', '@@v6.engine.dung_duoc_10_tu_trong_cau', 'states', 'PRODUCTIVE', 10], ['productive_100', '@@v6.engine.dung_duoc_100_tu', 'states', 'PRODUCTIVE', 100],
  ['communicative_10', '@@v6.engine.giao_tiep_voi_10_tu', 'states', 'COMMUNICATIVE', 10],
  ['delayed_80', '@@v6.engine.tri_nho_ben_nho_80_sau', 'metric', 'delayed_recall', 0.8],
  ['listening_85', '@@v6.engine.tai_thinh_nghe_dung_85', 'metric', 'listening_comprehension', 0.85],
  ['conversation_5', '@@v6.engine.hoan_thanh_5_hoi_thoai_ai', 'count', 'conversations', 5],
]);

export function badgesFrom(an, conversationsDone) {
  const order = STATES.slice(1);
  return BADGES.map(([id, label, kind, key, need]) => {
    let ok, prog;
    if (kind === 'states') { const have = Object.entries(an.states).filter(([k]) => order.indexOf(k) >= order.indexOf(key)).reduce((a, [, v]) => a + v, 0); ok = have >= need; prog = Math.min(1, have / need); }
    else if (kind === 'metric') { const v = an[key].value; ok = v !== null && v >= need; prog = v === null ? 0 : Math.min(1, v / need); }
    else { ok = conversationsDone >= need; prog = Math.min(1, conversationsDone / need); }
    return { id, label_vi: label, earned: ok, progress: r(prog, 2) };
  });
}

export const SESSION_BLOCKS = Lx.map([
  ['recall', '@@v6.engine.active_recall_on_tap', 10], ['new', '@@v6.engine.tu_moi', 12], ['mindmap', '@@v6.engine.mindmap_lien_tuong', 8],
  ['listen', '@@v6.engine.nghe_phat_am', 10], ['speak', '@@v6.engine.noi_hoi_thoai', 15], ['quiz', '@@v6.engine.quiz_tong_ket', 5],
]);

export function sessionPlan(minutes, due, fresh, ret) {
  const scale = minutes / 60;
  let blocks = SESSION_BLOCKS.map(([key, title, m]) => ({ key, title_vi: title, minutes: Math.max(3, Math.round(m * scale)) }));
  const byKey = Object.fromEntries(blocks.map((b) => [b.key, b]));
  const notes = [];
  if (ret !== null && ret < 0.75) { const move = Math.min(byKey.new.minutes - 3, Math.round(5 * scale)); byKey.new.minutes -= move; byKey.recall.minutes += move; notes.push(Lx('v6.engine.ty_le_nho_thap_nen_chuyen')); }
  if (!fresh) { byKey.recall.minutes += byKey.new.minutes; byKey.new.minutes = 0; notes.push(Lx('v6.engine.hom_nay_khong_co_tu_moi')); }
  if (!due && fresh) { byKey.new.minutes += byKey.recall.minutes - 3; byKey.recall.minutes = 3; }
  blocks = blocks.filter((b) => b.minutes > 0);
  return { minutes: blocks.reduce((a, b) => a + b.minutes, 0), blocks, notes };
}
