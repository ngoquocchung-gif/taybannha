const BASE = new URL('../data/', import.meta.url).href;
const cache = new Map();

async function getJSON(path) {
  if (cache.has(path)) return cache.get(path);
  const p = fetch(BASE + path, { cache: 'force-cache' }).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status} ${path}`);
    return r.json();
  });
  cache.set(path, p);
  try { return await p; } catch (e) { cache.delete(path); throw e; }
}

const num = (tid) => String(parseInt(String(tid).replace('T', ''), 10)).padStart(2, '0');

export const Vocab = {
  topics: null,
  index: null,
  byId: new Map(),
  plan: null,
  async init() {
    const [t, idx] = await Promise.all([getJSON('topics.json'), getJSON('index.json')]);
    this.topics = t;
    this.index = idx.rows.map((r) => ({ id: r[0], word: r[1], meaning_vi: r[2], topic_id: r[3], branch_id: r[4], cefr: r[5], ipa: r[6] }));
    this.byId = new Map(this.index.map((w) => [w.id, w]));
    return this;
  },
  async getPlan() { if (!this.plan) this.plan = await getJSON('plan.json'); return this.plan; },
  topic(tid) { return this.topics.topics.find((t) => t.id === tid); },
  branch(bid) {
    const t = this.topic(bid.split('-')[0]);
    return t && t.branches.find((b) => b.id === bid);
  },
  async topicWords(tid) {
    const data = await getJSON(`vocabulary/topic-${num(tid)}.json`);
    return data.words;
  },
  async word(id) {
    const meta = this.byId.get(id);
    if (!meta) return null;
    const words = await this.topicWords(meta.topic_id);
    return words.find((w) => w.id === id) || null;
  },
  async words(ids) {
    const tids = [...new Set(ids.map((id) => this.byId.get(id)?.topic_id).filter(Boolean))];
    await Promise.all(tids.map((t) => this.topicWords(t)));
    const out = [];
    for (const id of ids) { const w = await this.word(id); if (w) out.push(w); }
    return out;
  },
  async expressions(tid) { return getJSON(`expressions/topic-${num(tid)}.json`); },
  async dialogues(tid) { return (await getJSON(`dialogues/topic-${num(tid)}.json`)).dialogues; },
  async dialogue(did) { return (await this.dialogues(did.split('-')[0])).find((d) => d.id === did); },
  async report() { return getJSON('build_report.json'); },
  async smart(name) { return getJSON(`smart/${name}.json`); },
  async relations(id) { const d = await this.smart('relations'); return (d.rel[id] || []).map(([type, target, ev]) => ({ type, target, evidence: ev === undefined ? null : d.evidence[ev], label: window.AppI18n.t(`v6.rel.${type}`) })); },
  async visual(id) { const d = await this.smart('visuals'); return d.items[id] || null; },
  async contrastFor(id) { const d = await this.smart('contrast'); return d.lessons.filter((l) => l.word_ids.includes(id)); },
};
