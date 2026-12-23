import { sm2, GRADES } from './spaced-repetition.js';
import { dayKey, errText, Lx } from './util.js';
import { ACTIVITIES, skillOf, schedules, gradeFor, fsrsNext, errorTransition } from './engine.js';
import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';

export const SMART_DEFAULTS = { algorithm: 'sm2', session_minutes: 50, difficulty: 'auto', placement: null };
const EVENT_KEYS = ['ts', 'word_id', 'activity', 'correct', 'rt_ms', 'confidence', 'hint', 'self', 'interval_before'];

function errId(category, key) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  const s = `${category}|${key}`;
  for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0; h2 = Math.imul(h2 ^ s.charCodeAt(i), 2246822519) >>> 0; }
  return 'E' + (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).slice(0, 10);
}
const normText = (t) => String(t || '').toLowerCase().replace(/[^\w\s'-]/g, ' ').replace(/\s+/g, ' ').trim();

const DB_NAME = 'vozneli_vocab';
const FIELDS = ['word_id', 'ease', 'interval_days', 'reps', 'lapses', 'correct', 'wrong', 'reviews', 'last_review', 'next_review', 'favorite'];

function idb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('IndexedDB unavailable')); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbGet(key) {
  const db = await idb();
  return new Promise((res, rej) => { const r = db.transaction('kv').objectStore('kv').get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function idbSet(key, value) {
  const db = await idb();
  return new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(value, key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
}

function lsGet(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

const emptyState = () => ({ progress: {}, daily: {}, quizzes: [], skills: { vocabulary: [], listening: [], speaking: [] }, settings: { daily_goal: 20, accent: 'us' },
  events: [], errors: {}, sentences: [], palaces: [], smart: { ...SMART_DEFAULTS }, fsrs: {}, chats: { started: 0, done: 0, novel_words: 0 } });

export const Store = {
  mode: 'local',
  initData: '',
  state: emptyState(),
  prefs: lsGet('vz_v6_prefs', { theme: 'auto', rate: 1, voice_uk: '', voice_us: '' }),
  listeners: new Set(),
  _saveTimer: null,
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit() { this.listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } }); },
  setPref(k, v) { this.prefs[k] = v; lsSet('vz_v6_prefs', this.prefs); this.emit(); },

  async api(path, opts = {}) {
    const res = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', 'X-App-Session': this.initData, ...(opts.headers || {}) } });
    let data = null;
    try { data = await res.json(); } catch {}
    if (!res.ok || (data && data.ok === false)) throw new Error((data && data.message) || Lx('wp.error'));
    return data;
  },

  consent() { return lsGet('vz_v6_consent', null); },
  setConsent(v) { lsSet('vz_v6_consent', v); },

  async init({ initData }) {
    this.initData = initData || '';
    const consent = this.consent();
    if (this.initData && consent === true) {
      try { await this.loadServer(); this.mode = 'server'; return; } catch (e) { console.warn('server mode failed, using local', e); this.serverError = errText(e); }
    }
    this.mode = 'local';
    await this.loadLocal();
  },

  async loadServer() {
    const d = await this.api('/api/v6/state');
    const st = emptyState();
    st.settings = { ...st.settings, ...d.settings };
    for (const row of d.progress) {
      const rec = {}; FIELDS.forEach((f, i) => { rec[f] = row[i]; }); rec.favorite = !!rec.favorite;
      st.progress[rec.word_id] = rec;
    }
    for (const x of d.dashboard.daily || []) st.daily[x.day] = { new_count: x.new_count, review_count: x.review_count, correct: x.correct, wrong: x.wrong, seconds: x.seconds };
    st.quizzes = (d.dashboard.quizzes || []).map((q) => ({ ...q, wrong_ids: safeJSON(q.wrong_ids, []) }));
    st.serverSkills = d.dashboard.skills;
    try {
      const sm = await this.api('/api/v6/s/state');
      st.events = sm.events.map((row) => Object.fromEntries(EVENT_KEYS.map((k, i) => [k, row[i]])));
      st.errors = Object.fromEntries(sm.errors.map((e) => [e.id, e]));
      st.sentences = sm.sentences; st.palaces = sm.palaces; st.smart = { ...SMART_DEFAULTS, ...sm.settings }; st.chats = sm.chats;
      this.ai = !!sm.ai;
    } catch (e) { console.warn('smart state unavailable', e); }
    this.state = st;
    this.serverTime = d.server_time;
  },

  async loadLocal() {
    let st = null;
    try { st = await idbGet('state'); } catch { st = lsGet('vz_v6_state_fallback', null); }
    const base = emptyState();
    this.state = { ...base, ...(st || {}), smart: { ...base.smart, ...((st && st.smart) || {}) }, settings: { ...base.settings, ...((st && st.settings) || {}) } };
    this.ai = false;
  },

  saveLocal() {
    if (this.mode !== 'local') return;
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(async () => {
      try { await idbSet('state', this.state); } catch { lsSet('vz_v6_state_fallback', this.state); }
    }, 250);
  },

  rec(id) { return this.state.progress[id] || null; },

  bumpDaily(fields) {
    const k = dayKey();
    const d = this.state.daily[k] || { new_count: 0, review_count: 0, correct: 0, wrong: 0, seconds: 0 };
    for (const [f, v] of Object.entries(fields)) d[f] = (d[f] || 0) + v;
    this.state.daily[k] = d;
  },

  async review(wordId, grade, { activity = 'flashcard' } = {}) {
    if (!(grade in GRADES)) throw new Error('bad grade');
    const [res] = await this.attempt([{ word_id: wordId, activity, grade, correct: grade !== 'again' }]);
    return res.record;
  },

  scheduleLocal(wordId, grade, now) {
    const old = this.rec(wordId) || { word_id: wordId, ease: 2.5, interval_days: 0, reps: 0, lapses: 0, correct: 0, wrong: 0, reviews: 0, favorite: false };
    const isNew = !old.reviews;
    const ok = GRADES[grade] >= 3;
    const upd = sm2(old, grade, now);
    const f = this.state.fsrs[wordId];
    const nf = fsrsNext({ stability: f && f.stability, difficulty: f && f.difficulty, last_review: f ? old.last_review : null }, grade, now);
    this.state.fsrs[wordId] = { stability: nf.stability, difficulty: nf.difficulty };
    const rec = { ...old, ...upd, word_id: wordId, reviews: (old.reviews || 0) + 1, correct: (old.correct || 0) + (ok ? 1 : 0), wrong: (old.wrong || 0) + (ok ? 0 : 1) };
    if (this.state.smart.algorithm === 'fsrs') { rec.interval_days = nf.interval_days; rec.next_review = nf.next_review; }
    this.state.progress[wordId] = rec;
    this.bumpDaily({ new_count: isNew ? 1 : 0, review_count: isNew ? 0 : 1, correct: ok ? 1 : 0, wrong: ok ? 0 : 1 });
    return rec;
  },

  async trackLocal(wordId, activity, correct, answer, expected, now) {
    const skill = skillOf(activity);
    if (activity === 'placement') return null;
    const day = dayKey(now);
    const open = Object.values(this.state.errors).filter((e) => e.word_id === wordId && e.status !== 'resolved' && ['vocabulary', 'listening', 'pronunciation', 'confusion'].includes(e.category));
    if (correct) {
      let changed = null;
      for (const e of open) {
        if ((skill === 'pronunciation') !== (e.category === 'pronunciation')) continue;
        Object.assign(e, errorTransition(e, true, day, now)); changed = e.id;
      }
      return changed;
    }
    let category = skill === 'listening' ? 'listening' : skill === 'pronunciation' ? 'pronunciation' : skill === 'contrast' ? 'confusion' : 'vocabulary';
    if (category === 'vocabulary' && answer) {
      const other = Vocab.index.find((w) => w.word.toLowerCase() === normText(answer));
      if (other) {
        const rel = await Vocab.relations(wordId);
        if (rel.some((x) => x.target === other.id && ['confusable', 'synonym', 'antonym'].includes(x.type))) category = 'confusion';
      }
    }
    const key = ['vocabulary', 'confusion'].includes(category) ? `${wordId}|${normText(answer).slice(0, 60)}` : wordId;
    const id = errId(category, key);
    const meta = Vocab.byId.get(wordId);
    const cur = this.state.errors[id];
    if (cur) Object.assign(cur, errorTransition(cur, false, day, now), { last_seen: now });
    else this.state.errors[id] = { id, category, word_id: wordId, wrong: String(answer || ''), correct: String(expected || meta.word), count: 1, first_seen: now, last_seen: now,
      next_review: now + 600, fix_days: [], status: 'new', explanation_vi: L10n.meaning(meta) ? Lx('v6.storage.nghia_la', { word: meta.word, meaning_vi: L10n.meaning(meta) }) : '' };
    return id;
  },

  async attempt(items) {
    const now = Date.now() / 1000;
    const out = [];
    for (const it of items) {
      if (!(it.activity in ACTIVITIES)) throw new Error(`unknown activity ${it.activity}`);
      const skill = skillOf(it.activity);
      const self = it.activity === 'flashcard' ? 1 : 0;
      const rt = Number.isFinite(it.rt_ms) ? Math.max(0, Math.round(it.rt_ms)) : null;
      const conf = [1, 2, 3].includes(it.confidence) ? it.confidence : null;
      const hint = Math.max(0, Math.min(3, Number(it.hint || 0)));
      const grade = self && it.grade in GRADES ? it.grade : gradeFor(!!it.correct, rt, conf, hint, skill);
      const correct = self ? grade !== 'again' : !!it.correct;
      const prev = it.word_id ? this.rec(it.word_id) : null;
      this.state.events.push({ ts: now, word_id: it.word_id || null, activity: it.activity, correct: correct ? 1 : 0, rt_ms: rt, confidence: conf, hint, self, interval_before: prev ? prev.interval_days : null });
      const res = { word_id: it.word_id, activity: it.activity, correct, grade };
      if (this.mode !== 'server') {
        if (it.word_id && schedules(it.activity) && it.schedule !== false) res.record = this.scheduleLocal(it.word_id, grade, now);
        if (it.word_id) res.error = await this.trackLocal(it.word_id, it.activity, correct, it.answer, it.expected, now);
      }
      out.push(res);
    }
    if (this.mode === 'server') {
      try {
        const d = await this.api('/api/v6/s/events', { method: 'POST', body: JSON.stringify({ items: items.map((it) => ({ ...it, rt_ms: Number.isFinite(it.rt_ms) ? Math.round(it.rt_ms) : null })) }) });
        d.results.forEach((x, i) => {
          out[i].grade = x.grade;
          if (x.record) { const rec = { ...x.record, favorite: !!x.record.favorite }; this.state.progress[rec.word_id] = { ...(this.state.progress[rec.word_id] || {}), ...rec }; out[i].record = rec; }
          out[i].error = x.error;
        });
        if (d.results.some((x) => x.error)) this.refreshErrors();
      } catch (e) { console.warn('event sync failed', e); this.pendingError = true; }
    } else this.saveLocal();
    if (this.state.events.length > 60000) this.state.events.splice(0, this.state.events.length - 60000);
    this.emit();
    return out;
  },

  async refreshErrors() {
    if (this.mode !== 'server') return;
    try { const d = await this.api('/api/v6/s/errors'); this.state.errors = Object.fromEntries(d.errors.map((e) => [e.id, e])); this.emit(); } catch (e) { console.warn(e); }
  },

  async fixError(id, correct) {
    const now = Date.now() / 1000;
    if (this.mode === 'server') {
      const d = await this.api('/api/v6/s/errors', { method: 'POST', body: JSON.stringify({ id, correct }) });
      this.state.errors[id] = d.error;
    } else {
      const e = this.state.errors[id];
      if (!e) throw new Error('unknown error');
      Object.assign(e, errorTransition(e, correct, dayKey(now), now));
      this.saveLocal();
    }
    this.emit();
    return this.state.errors[id];
  },

  async setSmart(patch) {
    if (this.mode === 'server') {
      const body = { ...patch };
      if ('placement' in body) { if (body.placement === null) body.reset_placement = true; delete body.placement; }
      const d = await this.api('/api/v6/s/settings', { method: 'POST', body: JSON.stringify(body) });
      this.state.smart = { ...SMART_DEFAULTS, ...d.settings };
    } else {
      if (patch.algorithm && !['sm2', 'fsrs'].includes(patch.algorithm)) throw new Error('bad algorithm');
      if (patch.session_minutes && ![30, 45, 60].includes(Number(patch.session_minutes))) throw new Error('bad minutes');
      this.state.smart = { ...this.state.smart, ...patch };
      this.saveLocal();
    }
    this.emit();
  },

  async submitPlacement(answers, scored) {
    if (this.mode === 'server') {
      const d = await this.api('/api/v6/s/placement', { method: 'POST', body: JSON.stringify({ answers }) });
      await this.loadServer(); this.emit(); return d.result;
    }
    const now = Date.now() / 1000;
    await this.attempt(answers.map((a) => ({ word_id: a.word_id, activity: 'placement', correct: a.chosen === a.word_id })));
    for (const a of answers) if (a.chosen === a.word_id) {
      const old = this.rec(a.word_id) || { word_id: a.word_id, ease: 2.5, interval_days: 0, reps: 0, lapses: 0, correct: 0, wrong: 0, reviews: 0, favorite: false };
      const upd = sm2(old, 'easy', now);
      this.state.progress[a.word_id] = { ...old, ...upd, reviews: (old.reviews || 0) + 1, correct: (old.correct || 0) + 1 };
    }
    this.state.smart.placement = { ...scored, ts: now };
    this.saveLocal(); this.emit();
    return scored;
  },

  async savePalace(p) {
    if (this.mode === 'server') {
      const d = await this.api('/api/v6/s/palace', { method: 'POST', body: JSON.stringify({ palace: p }) });
      p = d.palace;
    } else if (this.state.palaces.length >= 10 && !this.state.palaces.some((x) => x.id === p.id)) throw new Error(Lx('v6.storage.toi_da_10_cung_dien_tri'));
    this.state.palaces = [...this.state.palaces.filter((x) => x.id !== p.id), p];
    this.saveLocal(); this.emit();
    return p;
  },

  async deletePalace(id) {
    if (this.mode === 'server') await this.api('/api/v6/s/palace', { method: 'POST', body: JSON.stringify({ id, delete: true }) });
    this.state.palaces = this.state.palaces.filter((x) => x.id !== id);
    this.saveLocal(); this.emit();
  },

  addLocalSentence(s) { this.state.sentences.unshift(s); this.state.sentences = this.state.sentences.slice(0, 300); this.saveLocal(); this.emit(); },

  pushSkill(skill, ok, sync = true) {
    const arr = this.state.skills[skill] || (this.state.skills[skill] = []);
    arr.push(ok ? 1 : 0);
    if (arr.length > 200) arr.splice(0, arr.length - 200);
    if (sync && this.mode === 'server' && skill !== 'vocabulary') this.api('/api/v6/skill', { method: 'POST', body: JSON.stringify({ skill, correct: ok }) }).catch(() => {});
    if (sync) { this.saveLocal(); this.emit(); }
  },

  async toggleFavorite(wordId) {
    const rec = this.rec(wordId) || { word_id: wordId, ease: 2.5, interval_days: 0, reps: 0, lapses: 0, correct: 0, wrong: 0, reviews: 0 };
    rec.favorite = !rec.favorite;
    this.state.progress[wordId] = rec;
    if (this.mode === 'server') {
      try { await this.api('/api/v6/favorite', { method: 'POST', body: JSON.stringify({ word_id: wordId, favorite: rec.favorite }) }); } catch (e) { console.warn(e); }
    } else this.saveLocal();
    this.emit();
    return rec.favorite;
  },

  async saveQuiz(kind, topicId, answers, { scheduled = false } = {}) {
    const now = Date.now() / 1000;
    const total = answers.length, correct = answers.filter((a) => a.correct).length;
    const wrongIds = [...new Set(answers.filter((a) => !a.correct && a.word_id).map((a) => a.word_id))];
    if (!scheduled) {
      const items = answers.filter((a) => a.word_id).map((a) => ({ word_id: a.word_id, activity: a.activity || (a.skill === 'listening' ? 'listen_pick' : 'mc_meaning'), correct: !!a.correct, rt_ms: a.rt_ms, answer: a.answer, expected: a.expected }));
      if (items.length) await this.attempt(items);
    }
    for (const a of answers.filter((x) => !x.word_id && x.skill)) this.pushSkill(a.skill, a.correct, false);
    if (this.mode === 'server') {
      try {
        await this.api('/api/v6/quiz', { method: 'POST', body: JSON.stringify({ kind, topic_id: topicId, answers, scheduled: true }) });
        await this.loadServer();
      } catch (e) { console.warn('quiz sync failed', e); }
    } else {
      this.state.quizzes.unshift({ id: Date.now(), kind, topic_id: topicId, total, correct, wrong_ids: wrongIds, created_at: now });
      this.state.quizzes = this.state.quizzes.slice(0, 500);
      this.saveLocal();
    }
    this.emit();
    return { total, correct, wrongIds };
  },

  addSeconds(sec) {
    sec = Math.max(0, Math.min(600, Math.round(sec)));
    if (!sec) return;
    this.bumpDaily({ seconds: sec });
    if (this.mode === 'server') this.api('/api/v6/time', { method: 'POST', body: JSON.stringify({ seconds: sec }) }).catch(() => {});
    else this.saveLocal();
  },

  async setSettings(patch) {
    this.state.settings = { ...this.state.settings, ...patch };
    if (this.mode === 'server') {
      const d = await this.api('/api/v6/settings', { method: 'POST', body: JSON.stringify(patch) });
      this.state.settings = { ...this.state.settings, ...d.settings };
    } else this.saveLocal();
    this.emit();
  },

  async exportBackup() {
    if (this.mode === 'server') return (await this.api('/api/v6/backup')).backup;
    const st = this.state;
    return {
      format: 'vocab6000-backup', version: 2, exported_at: Date.now() / 1000, settings: st.settings,
      progress: Object.values(st.progress), daily: Object.entries(st.daily).map(([day, d]) => ({ day, ...d })), quizzes: st.quizzes,
      smart: { event_cols: ['word_id', 'activity', 'skill', 'correct', 'rt_ms', 'confidence', 'hint', 'self', 'interval_before', 'answer', 'expected', 'day', 'ts'],
        events: st.events.map((e) => [e.word_id, e.activity, skillOf(e.activity), e.correct, e.rt_ms, e.confidence, e.hint, e.self, e.interval_before, null, null, dayKey(e.ts), e.ts]),
        errors: Object.values(st.errors), fsrs: Object.entries(st.fsrs).map(([w, f]) => [w, f.stability, f.difficulty]), settings: st.smart, sentences: st.sentences, palaces: st.palaces },
    };
  },

  async importBackup(data, mode = 'merge') {
    if (!data || data.format !== 'vocab6000-backup' || !Array.isArray(data.progress)) throw new Error(Lx('v6.storage.file_sao_luu_khong_dung_dinh'));
    if (this.mode === 'server') {
      const r = await this.api('/api/v6/backup', { method: 'POST', body: JSON.stringify({ backup: data, mode }) });
      await this.loadServer(); this.emit(); return r.result;
    }
    if (mode === 'replace') this.state.progress = {};
    let n = 0;
    for (const it of data.progress) {
      if (!it || typeof it.word_id !== 'string') continue;
      const old = this.state.progress[it.word_id];
      if (old && mode === 'merge' && (old.last_review || 0) >= (it.last_review || 0)) continue;
      this.state.progress[it.word_id] = { ...it, favorite: !!it.favorite };
      n++;
    }
    for (const d of data.daily || []) if (d && /^\d{4}-\d{2}-\d{2}$/.test(d.day)) this.state.daily[d.day] = { ...(this.state.daily[d.day] || {}), ...d };
    if (Array.isArray(data.quizzes)) this.state.quizzes = [...data.quizzes, ...this.state.quizzes].slice(0, 500);
    if (data.settings) this.state.settings = { ...this.state.settings, ...data.settings };
    const sm = data.smart;
    let ev = 0;
    if (mode === 'replace') Object.assign(this.state, { events: [], errors: {}, fsrs: {}, sentences: [], palaces: [] });
    if (sm && Array.isArray(sm.events)) {
      const cols = sm.event_cols || [];
      const have = new Set(this.state.events.map((e) => `${Math.round(e.ts * 1000)}|${e.word_id}|${e.activity}`));
      for (const row of sm.events) {
        const e = Object.fromEntries(cols.map((c, i) => [c, row[i]]));
        if (!(e.activity in ACTIVITIES) || !Number.isFinite(Number(e.ts))) continue;
        const k = `${Math.round(Number(e.ts) * 1000)}|${e.word_id}|${e.activity}`;
        if (have.has(k)) continue;
        have.add(k); ev++;
        this.state.events.push({ ts: Number(e.ts), word_id: e.word_id || null, activity: e.activity, correct: e.correct ? 1 : 0, rt_ms: e.rt_ms ?? null, confidence: e.confidence ?? null, hint: e.hint || 0, self: e.self ? 1 : 0, interval_before: e.interval_before ?? null });
      }
      this.state.events.sort((a, b) => a.ts - b.ts);
      for (const e of sm.errors || []) if (e && e.id) this.state.errors[e.id] = { ...e, fix_days: typeof e.fix_days === 'string' ? safeJSON(e.fix_days, []) : (e.fix_days || []) };
      for (const [w, s2, d2] of sm.fsrs || []) this.state.fsrs[w] = { stability: s2, difficulty: d2 };
      if (sm.settings) this.state.smart = { ...this.state.smart, ...sm.settings };
      if (Array.isArray(sm.sentences)) this.state.sentences = [...sm.sentences, ...this.state.sentences].slice(0, 300);
      if (Array.isArray(sm.palaces)) for (const p of sm.palaces) this.state.palaces = [...this.state.palaces.filter((x) => x.id !== p.id), p].slice(0, 10);
    }
    this.saveLocal(); this.emit();
    return { imported: n, events: ev };
  },

  async resetLocal() { this.state = emptyState(); this.saveLocal(); this.emit(); },
};

function safeJSON(s, d) { try { return typeof s === 'string' ? JSON.parse(s) : (s || d); } catch { return d; } }
