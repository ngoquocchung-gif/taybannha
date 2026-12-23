import { Lx, h, toast, errText } from './util.js';

const SOURCE = 'vi';
const BATCH = 20;
const RETRY_MS = 60000;

export const L10n = {
  lang: SOURCE,
  words: new Map(),
  texts: new Map(),
  sounds: new Set(),
  api: null,
  blockedUntil: 0,
  inflight: new Map(),
  queue: [],
  timer: null,
  observer: null,

  get isSource() { return this.lang === SOURCE; },

  async init(store, lang = window.AppI18n.support()) {
    this.api = store.initData ? (path, opts) => store.api(path, opts) : null;
    this.lang = lang;
    this.words = new Map();
    this.texts = new Map();
    this.sounds = new Set();
    this.inflight = new Map();
    this.queue = [];
    this.blockedUntil = 0;
    if (this.isSource || !this.api) return;
    try { this.absorb(lang, await this.api(`/api/v6/l10n?lang=${encodeURIComponent(lang)}`)); } catch (e) { console.warn('l10n cache', e); }
  },

  absorb(lang, data) {
    if (lang !== this.lang || !data) return;
    for (const [k, v] of Object.entries(data.words || {})) this.words.set(k, v);
    for (const [k, v] of Object.entries(data.texts || {})) this.texts.set(k, v);
    for (const s of data.sounds || []) this.sounds.add(s);
  },

  meaning(w) { return this.isSource ? w.meaning_vi || '' : this.words.get(w.id)?.meaning || ''; },
  others(w) { return this.isSource ? w.additional_meanings || [] : this.words.get(w.id)?.other || []; },
  senses(w) { return [this.meaning(w), ...this.others(w)].filter(Boolean); },
  label(w) { return this.meaning(w) || Lx('v6.l10n.no_meaning'); },
  usageNote(w) { return this.isSource ? w.usage_note || '' : this.words.get(w.id)?.note || ''; },
  exampleTr(w) { return this.isSource ? w.example_vi || '' : this.words.get(w.id)?.example || ''; },

  name(vi, en) { return this.isSource ? vi : (this.lang !== 'en' && this.texts.get(vi)) || en || ''; },
  sub(vi, en) { return this.name(vi, en) === en ? '' : en; },
  line(vi, en) { return this.isSource ? vi || '' : (this.lang !== 'en' && this.texts.get(vi)) || ''; },
  note(vi) { return this.isSource ? vi || '' : this.texts.get(vi) || ''; },

  missing({ words = [], names = [], lines = [], notes = [] }) {
    if (this.isSource) return [];
    const out = new Map();
    for (const w of words) {
      const id = typeof w === 'string' ? w : w?.id;
      if (id && !this.words.has(id)) out.set(`w:${id}`, { id });
    }
    const add = (vi, en) => { if (vi && vi.length <= 600 && !this.texts.has(vi)) out.set(`t:${vi}`, { pair: [vi, en || ''] }); };
    if (this.lang !== 'en') for (const [vi, en] of [...names, ...lines]) add(vi, en);
    for (const vi of notes) add(vi, '');
    return [...out];
  },

  async ensure(need) {
    const todo = this.missing(need);
    if (!todo.length) return true;
    if (!this.api || Date.now() < this.blockedUntil) return false;
    const lang = this.lang;
    const waits = new Set();
    const fresh = [];
    for (const [key, item] of todo) {
      if (this.inflight.has(key)) waits.add(this.inflight.get(key));
      else fresh.push([key, item]);
    }
    for (let i = 0; i < fresh.length; i += BATCH) {
      const part = fresh.slice(i, i + BATCH);
      const run = this.request(lang, part.map(([, item]) => item)).finally(() => part.forEach(([key]) => this.inflight.delete(key)));
      part.forEach(([key]) => this.inflight.set(key, run));
      waits.add(run);
      if (!(await run)) break;
    }
    return (await Promise.all(waits)).every(Boolean);
  },

  async request(lang, items) {
    try {
      const body = { lang, words: items.filter((x) => x.id).map((x) => x.id), texts: items.filter((x) => x.pair).map((x) => x.pair) };
      this.absorb(lang, await this.api('/api/v6/l10n', { method: 'POST', body: JSON.stringify(body) }));
      return true;
    } catch (e) {
      if (lang === this.lang && Date.now() >= this.blockedUntil) toast(Lx('v6.l10n.failed', { message: errText(e) }), 5000);
      this.blockedUntil = Date.now() + RETRY_MS;
      return false;
    }
  },

  gloss(w) { return this.meaning(w) || this.pending('…', { words: [w.id] }, () => this.label(w)); },
  nameNode(vi, en) {
    return this.isSource || this.lang === 'en' || this.texts.has(vi) ? this.name(vi, en) : this.pending(en, { names: [[vi, en]] }, () => this.name(vi, en));
  },
  lineNode(vi, en) {
    return this.isSource || this.lang === 'en' || this.texts.has(vi) || !vi ? this.line(vi, en) : this.pending('…', { lines: [[vi, en]] }, () => this.line(vi, en));
  },

  noteNode(vi) {
    return this.isSource || this.texts.has(vi) || !vi ? this.note(vi) : this.pending('…', { notes: [vi] }, () => this.note(vi));
  },
  lessonTitle(lesson) { return this.isSource ? lesson.title : lesson.words.join(' / '); },

  pending(placeholder, need, read) {
    const el = h('span', { class: 'l10n-wait' }, placeholder);
    el._l10n = { need, read };
    if (typeof IntersectionObserver === 'function') {
      if (!this.observer) this.observer = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { this.observer.unobserve(en.target); this.later(en.target); } }));
      this.observer.observe(el);
    } else this.later(el);
    return el;
  },

  later(el) {
    this.queue.push(el);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 80);
  },

  async flush() {
    const els = this.queue.splice(0);
    const need = { words: [], names: [], lines: [], notes: [] };
    for (const el of els) for (const [k, v] of Object.entries(el._l10n.need)) need[k].push(...v);
    await this.ensure(need);
    for (const el of els) el.textContent = el._l10n.read();
  },

  size() { return this.words.size + this.texts.size; },

  async clear() {
    if (!this.api || this.isSource) return;
    await this.api('/api/v6/l10n', { method: 'POST', body: JSON.stringify({ clear: true, lang: this.lang }) });
    this.words = new Map();
    this.texts = new Map();
    this.blockedUntil = 0;
  },
};
